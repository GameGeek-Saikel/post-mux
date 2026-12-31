# 生产入口。只接受本机服务通过 stdin 传入的一份稿件，不从网页读取命令。
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = [Text.Encoding]::UTF8

function Get-EdgeWindows {
    $children = $AE::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,
        [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($window in $children) {
        if ($window.Current.ClassName -ne 'Chrome_WidgetWin_1') { continue }
        $owner = Get-Process -Id $window.Current.ProcessId -ErrorAction SilentlyContinue
        if ($owner -and $owner.Path -ieq $edgePath) { $window }
    }
}

function Test-Entry($Job) {
    switch ($Job.platform) {
        'patreon' { return $Job.url -ceq 'https://www.patreon.com/posts/new' }
        'afdian' { return $Job.url -ceq 'https://afdian.com/edit/article' }
        'heybox' { return $Job.url -ceq 'https://www.xiaoheihe.cn/creator/editor/draft/image_text' }
        'bilibili' { return $Job.url -ceq 'https://t.bilibili.com/' }
        'bilibili-article' { return $Job.url -ceq 'https://member.bilibili.com/platform/upload/text/new-edit' }
        'x' { return $Job.url -ceq 'https://x.com/compose/post' }
        'reddit' { return $Job.url -cmatch '^https://www\.reddit\.com/(submit|r/[a-zA-Z0-9_]{2,21}/submit/\?type=TEXT)\z' }
        'discord' { return $Job.url -cmatch '^https://discord\.com/channels/[1-9]\d{16,19}/[1-9]\d{16,19}\z' }
        default { return $false }
    }
}

function Test-OpenedPage($Job, $Url) {
    switch ($Job.platform) {
        # 两个编辑器在打开时分配新草稿地址，仅允许对应的新建路径。
        'patreon' { return $Url -cmatch '^https://www\.patreon\.com/(?:[a-zA-Z0-9_-]+/)?posts/[0-9]+/edit\z' }
        'heybox' { return $Url -cmatch '^https://www\.xiaoheihe\.cn/creator/editor/draft/image_text(?:/local_[a-zA-Z0-9_]+(?:\?draft_session_id=[a-zA-Z0-9_-]{1,96})?)?\z' }
        default { return $Url -ceq $Job.url }
    }
}

function Open-Editor($Job) {
    if (!(Test-Entry $Job)) { throw 'page' }
    $openingFrom = [LabPaste]::GetForegroundWindow()
    $windows = @(Get-EdgeWindows)
    $old = @($windows | ForEach-Object { $_.Current.NativeWindowHandle })
    $dedicated = @($windows | Where-Object { [LabPaste]::IsWorkspace($_.Current.NativeWindowHandle) })
    if ($dedicated.Count -gt 1) { throw 'window' }
    $before = @()
    if ($dedicated.Count) {
        $target = [IntPtr]$dedicated[0].Current.NativeWindowHandle
        $before = @(Get-BrowserTabs $dedicated[0] | ForEach-Object Id)
        if (!$before.Count) { throw 'window' }
    }
    if ([LabPaste]::GetForegroundWindow() -ne $openingFrom) { throw 'focus' }
    if ($dedicated.Count) {
        if ($openingFrom -ne $target) {
            [void][LabPaste]::SetForegroundWindow($target)
            for ($i=0; $i -lt 15 -and [LabPaste]::GetForegroundWindow() -ne $target; $i++) { Start-Sleep -Milliseconds 100 }
            if ([LabPaste]::GetForegroundWindow() -ne $target) { throw 'focus' }
        }
        Start-Process -FilePath $edgePath -ArgumentList $launch
    } else {
        Start-Process -FilePath $edgePath -ArgumentList '--new-window',$launch
    }
    $limit = [DateTime]::UtcNow.AddSeconds(20)
    $reason = 'window'
    $handle = $null
    do {
        Start-Sleep -Milliseconds 300
        if (!$handle) {
            $targets = @(foreach ($candidate in Get-EdgeWindows) {
                $key = $candidate.Current.NativeWindowHandle
                if ($dedicated.Count) {
                    if ([IntPtr]$key -ne $target -or ![LabPaste]::IsWorkspace($key)) { continue }
                } elseif ($key -in $old) { continue }
                $new = Get-AddedTab $before @(Get-BrowserTabs $candidate)
                if ($new) { [pscustomobject]@{ Window=$candidate; Tab=$new } }
            })
            if (!$targets.Count) { continue }
            if ($targets.Count -ne 1) { throw 'window' }
            $win = $targets[0].Window
            $tab = $targets[0].Tab
            $handle = [IntPtr]$win.Current.NativeWindowHandle
        }
        Assert-ActiveTab $tab
        $reason = 'page'
        $docs = @(Find-Controls $win Document | Where-Object {
            !$_.Current.IsOffscreen -and (Test-OpenedPage $Job (Read-Value $_))
        })
        if ($docs.Count -gt 1) { throw 'page' }
        if (!$docs.Count) {
            if (!$dedicated.Count -and $launch -cne $Job.url -and ![LabPaste]::IsWorkspace($handle)) {
                $bridge = @(Find-Controls $win Document | Where-Object { !$_.Current.IsOffscreen -and (Read-Value $_) -ceq $launch })
                if ($bridge.Count -eq 1 -and ![LabPaste]::MarkWorkspace($handle)) { throw 'window' }
            }
            continue
        }
        $doc = $docs[0]
        $url = Read-Value $doc
        if (!(Test-OpenedPage $Job $url)) { throw 'page' }
        if (!$dedicated.Count -and ![LabPaste]::MarkWorkspace($handle)) { throw 'window' }
        $reason = 'editor'
        $parentPage = $null
        if ($Job.platform -eq 'bilibili-article') {
            $parentPage = $doc
            $doc = Get-BilibiliArticleFrame $parentPage
            if (!$doc) { continue }
            $url = Read-Value $doc
        }
        if (!(Find-Fields $doc $Job)) { continue }
        # 给编辑器留出恢复旧稿的时间。之后所有步骤均绑定同一文档和地址。
        if ($Job.platform -eq 'discord') { Start-Sleep -Milliseconds 3500 }
        else { Start-Sleep -Milliseconds 1100 }
        Assert-ActiveTab $tab
        # 小黑盒会在编辑器加载后分配本机草稿地址。只在首次写入前等待入口跳转稳定。
        if ($Job.platform -eq 'heybox' -and (Read-Value $doc) -cne $url) {
            if ($url -cne $Job.url) { throw 'page' }
            continue
        }
        # 只在首次聚焦前请求一次激活。
        # 前台已经切到其他应用时不抢回焦点，后续粘贴始终保留焦点保护。
        if ([LabPaste]::GetForegroundWindow() -ne $handle) {
            if ($openingFrom -ne [IntPtr]::Zero -and [LabPaste]::GetForegroundWindow() -eq $openingFrom) {
                [void][LabPaste]::SetForegroundWindow($handle)
            }
            while ([LabPaste]::GetForegroundWindow() -ne $handle -and [DateTime]::UtcNow -lt $limit) {
                Start-Sleep -Milliseconds 150
            }
            if ([LabPaste]::GetForegroundWindow() -ne $handle) { throw 'focus' }
            Assert-ActiveTab $tab
        }
        return [pscustomobject]@{ Handle=$handle; Tab=$tab; Doc=$doc; Url=$url; Started=$false; ParentPage=$parentPage; Entry=$Job.url }
    } while ([DateTime]::UtcNow -lt $limit)
    throw $reason
}

$mutex = [System.Threading.Mutex]::new($false,'Local\PostMux.WindowsFill')
$locked = $false
$session = $null
try {
    try { $locked = $mutex.WaitOne(0) }
    catch [System.Threading.AbandonedMutexException] { $locked = $true }
    if (!$locked) { throw 'busy' }
    $job = [Console]::In.ReadToEnd() | ConvertFrom-Json
    $launch = $job.url
    if ($job.launch -cmatch '^http://127\.0\.0\.1:[0-9]{1,5}/post-mux-group/[a-f0-9]{48}\z') { $launch = $job.launch }
    $edgePath = @(${env:ProgramFiles(x86)},$env:ProgramFiles,$env:LOCALAPPDATA) |
        Where-Object { $_ } | ForEach-Object { Join-Path $_ 'Microsoft\Edge\Application\msedge.exe' } |
        Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } | Select-Object -First 1
    if (!$edgePath) { throw 'edge' }
    . (Join-Path $PSScriptRoot 'paste.ps1')
    $session = Open-Editor $job
    . (Join-Path $PSScriptRoot 'special.ps1')
    Assert-SpecialEmpty $session $job
    Invoke-EditorFill $session $job
    try { Invoke-SpecialFields $session $job }
    catch { if ($_.Exception.Message -eq 'focus') { throw }; throw 'special' }
    'filled'
} catch {
    $code = $_.Exception.Message
    if ($code -in @('special','mismatch','focus','media','x-unavailable','x-lines','x-object','x-empty')) { $code }
    elseif ($session -and $session.Started) { 'partial' }
    elseif ($code -in @('busy','edge','window','page','editor','occupied')) { $code }
    else { 'failed' }
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
