. (Join-Path $PSScriptRoot 'chooser.ps1')
# Patreon 的通用文件在正文之外，上传后会显示为带文件名的链接。
function Get-PatreonFiles($Doc) {
    Find-Controls $Doc Hyperlink | Where-Object { $_.Current.ClassName -match '(^|[ _])fileNameContainer( |$)' }
}

function Test-PatreonFiles($Doc, $Files) {
    $names = @(Get-PatreonFiles $Doc | ForEach-Object { $_.Current.Name })
    $expected = @($Files | Where-Object { $_.kind -eq 'attachment' } | ForEach-Object { [IO.Path]::GetFileName($_.path) })
    if ($names.Count -ne $expected.Count) { return $false }
    foreach ($name in $expected) {
        if ($name -cnotin $names) { return $false }
    }
    return $true
}

# 只统计编辑器内的媒体或平台专用的附件控件，避免把信息流头像当成稿件。
function Get-MediaCount($Session, $Job, $Body) {
    $doc = $Session.Doc
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
    switch ($Job.platform) {
        'bilibili' {
            $scope = $walker.GetParent($walker.GetParent($Body))
            $items = $scope.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)
            return @($items | Where-Object { $_.Current.ClassName -match '^bili-pics-uploader__item( |$)' }).Count
        }
        'discord' { $pattern = '^(移除附件|删除附件|移除文件|删除文件|Remove Attachment|Remove File|移除檔案)' }
        'x' { $pattern = '^(移除媒体|移除媒體|移除图片|删除媒体|Remove media|Remove image|Remove video|移除)$' }
        'heybox' {
            $groups = @(Find-Controls $doc Group | Where-Object {
                $_.Current.ClassName -match '(^| )editor-image-wrapper__box-image( |$)'
            })
            return $groups.Count
        }
        'patreon' {
            $inline = @(Find-Controls $Body Group | Where-Object { $_.Current.ClassName -match '^(custom-image|audio|video|attachment|file|custom-video)-node-view-wrapper' }).Count
            return $inline + @(Get-PatreonFiles $doc).Count
        }
        'reddit' {
            $images = @(Find-Controls $Body Image | Where-Object { $_.Current.ClassName -match 'object-contain' }).Count
            $videos = @(Find-Controls $Body Group | Where-Object { $_.Current.ClassName -match 'object-cover' }).Count
            return $images + $videos
        }
        default {
            $images = @(Find-Controls $Body Image).Count
            $players = @(Find-Controls $Body Button | Where-Object { $_.Current.Name -match '^(播放|Play|暂停|Pause|移除附件|Remove attachment)' }).Count
            return $images + $players
        }
    }
    $count = @(Find-Controls $doc Button | Where-Object { $_.Current.Name -match $pattern }).Count
    return $count
}

function Assert-NoMedia($Session, $Job, $Body) {
    if ((Get-MediaCount $Session $Job $Body) -gt 0) { throw 'occupied' }
    if ($Job.platform -eq 'patreon' -and @(Find-Controls $Session.Doc Button | Where-Object {
        $_.Current.Name -match '^(移除媒体|删除媒体|替换媒体|播放$|Remove media|Replace media|Play$)'
    }).Count) { throw 'occupied' }
}

function Send-PostFiles($Session, $Job, $Body, $Files) {
    Assert-Context $Session
    if (!$Body.Current.HasKeyboardFocus -or ![System.Windows.Automation.Automation]::Compare($Body, $AE::FocusedElement)) { throw 'focus' }
    if ($Job.platform -eq 'bilibili-article') {
        $range = $Body.GetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern).DocumentRange
        $range.MoveEndpointByRange([System.Windows.Automation.Text.TextPatternRangeEndpoint]::Start,
            $range,[System.Windows.Automation.Text.TextPatternRangeEndpoint]::End)
        Assert-Context $Session
        $range.Select()
        Start-Sleep -Milliseconds 300
    }
    $paths = [System.Collections.Specialized.StringCollection]::new()
    foreach ($file in $Files) { [void]$paths.Add($file.path) }
    $data = [System.Windows.Forms.DataObject]::new()
    $data.SetFileDropList($paths)
    [System.Windows.Forms.Clipboard]::SetDataObject($data,$true,5,80)
    $sequence = [LabPaste]::GetClipboardSequenceNumber()
    try {
        $actual = [System.Windows.Forms.Clipboard]::GetFileDropList()
        if (($actual -join '|') -cne ($paths -join '|')) { throw 'focus' }
        Assert-Context $Session
        if (!$Body.Current.HasKeyboardFocus -or ![System.Windows.Automation.Automation]::Compare($Body, $AE::FocusedElement)) { throw 'focus' }
        [LabPaste]::PasteOnce($Session.Handle, $sequence)
        Start-Sleep -Milliseconds 900
    } finally {
        if ($sequence -eq [LabPaste]::GetClipboardSequenceNumber()) { [System.Windows.Forms.Clipboard]::Clear() }
    }
}

function Invoke-EditorFill($Session, $Job) {
    Invoke-EditorText $Session $Job
    if (!$Job.media.Count) { return }
    try {
        Assert-Context $Session
        $pair = Find-Fields $Session.Doc $Job
        if (!$pair -or !(Test-Title $pair.Title $Job.title)) { throw 'media' }
        $beforeText = ([string](Read-Text $pair.Body)) -replace '\r\n?', "`n"
        Assert-NoMedia $Session $Job $pair.Body
        if ($Job.platform -in @('heybox','bilibili')) {
            $index = 0
            foreach ($file in $Job.media) {
                $control = if ($Job.platform -eq 'heybox') { 'editor-image-wrapper__box upload' }
                    elseif ($index -eq 0) { 'bili-dyn-publishing__tools__item pic' }
                    else { 'bili-pics-uploader__add' }
                Invoke-PhotoInput $Session $control
                if ($Job.platform -eq 'bilibili' -and !$index -and [LabPaste]::GetForegroundWindow() -eq $Session.Handle) {
                    Invoke-PhotoInput $Session 'bili-pics-uploader__add'
                }
                Select-PostFile $Session $file
                $index++
                $limit = [DateTime]::UtcNow.AddSeconds(20)
                do {
                    Start-Sleep -Milliseconds 600
                    Assert-Context $Session
                    if ([DateTime]::UtcNow -ge $limit) { throw 'media' }
                } until ((Get-MediaCount $Session $Job $pair.Body) -eq $index)
            }
        } elseif ($Job.platform -eq 'patreon') {
            $index = 0
            $attempted = @()
            foreach ($file in $Job.media) {
                $attempted += $file
                $index++
                if ($file.kind -eq 'image') {
                    $pair.Body.SetFocus()
                    Start-Sleep -Milliseconds 200
                    Send-PostFiles $Session $Job $pair.Body @($file)
                } else {
                    Invoke-UploadControl $Session Button @('点击在下方添加','Click to add below')
                    $names = switch ($file.kind) {
                        'video' { '视频','Video' }
                        'audio' { '音频','Audio' }
                        'attachment' { '附件','Attachment' }
                        default { throw 'media' }
                    }
                    Invoke-UploadControl $Session MenuItem $names
                    Select-PostFile $Session $file
                }
                $limit = [DateTime]::UtcNow.AddSeconds(35)
                do {
                    Start-Sleep -Milliseconds 800
                    Assert-Context $Session
                    if ([DateTime]::UtcNow -ge $limit) { throw 'media' }
                    $pair = Find-Fields $Session.Doc $Job
                    if (!$pair -or !(Test-Title $pair.Title $Job.title)) { throw 'media' }
                    $loaded = Get-MediaCount $Session $Job $pair.Body
                    $content = [string](Read-Text $pair.Body)
                    if ($content -match '上传失败|Upload failed' -or $loaded -gt $index) { throw 'media' }
                } until ($loaded -eq $index -and $content -notmatch '正在上传|Uploading' -and
                    (Test-PatreonFiles $Session.Doc $attempted))
            }
        } else {
            Send-PostFiles $Session $Job $pair.Body $Job.media
        }
        for ($i=0; $i -lt 12; $i++) {
            Start-Sleep -Milliseconds 650
            Assert-Context $Session
            $pair = Find-Fields $Session.Doc $Job
            if (!$pair -or !(Test-Title $pair.Title $Job.title)) { throw 'media' }
            $count = Get-MediaCount $Session $Job $pair.Body
            if ($count -lt $Job.media.Count) { continue }
            if ($Job.platform -eq 'patreon' -and !(Test-PatreonFiles $Session.Doc $Job.media)) { throw 'media' }
            if ($count -gt $Job.media.Count) { throw 'media' }
            if ($Job.platform -in @('reddit','bilibili-article','afdian','patreon')) {
                $after = ([string](Read-Text $pair.Body)) -replace '\r\n?', "`n"
                if (!$after.StartsWith($beforeText,[StringComparison]::Ordinal)) { throw 'media' }
            } elseif (!(Test-Body $pair.Body $Job)) { throw 'media' }
            return
        }
        throw 'media'
    } catch {
        if ($_.Exception.Message -eq 'focus') { throw }
        throw 'media'
    }
}
