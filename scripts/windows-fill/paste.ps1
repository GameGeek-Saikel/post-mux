# 只提供 Ctrl+V。每次重新核对目标文档、前台窗口、控件、焦点以及剪贴板。
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type -Path (Join-Path $PSScriptRoot 'Paste.cs')
. (Join-Path $PSScriptRoot 'controls.ps1')
. (Join-Path $PSScriptRoot 'tabs.ps1')

function ConvertTo-ClipboardHtml([string]$Fragment) {
    # CF_HTML 使用 UTF-8 字节偏移。不能直接使用 .NET 的 UTF-16 字符数。
    $head = '<html><body><!--StartFragment-->'
    $tail = '<!--EndFragment--></body></html>'
    $template = "Version:1.0`r`nStartHTML:{0:D10}`r`nEndHTML:{1:D10}`r`nStartFragment:{2:D10}`r`nEndFragment:{3:D10}`r`n"
    $start = ($template -f 0,0,0,0).Length
    $first = $start + $head.Length
    $last = $first + [Text.Encoding]::UTF8.GetByteCount($Fragment)
    return ($template -f $start,($last + $tail.Length),$first,$last) + $head + $Fragment + $tail
}

function Set-PostClipboard([string]$Plain, [string]$Html) {
    $text = $Plain -replace '\r?\n', "`r`n"
    $data = [System.Windows.Forms.DataObject]::new()
    $data.SetData([System.Windows.Forms.DataFormats]::UnicodeText,$false,$text)
    if ($Html) {
        $cf = ConvertTo-ClipboardHtml $Html
        $data.SetData([System.Windows.Forms.DataFormats]::Html,$false,$cf)
    }
    [System.Windows.Forms.Clipboard]::SetDataObject($data,$true,5,80)
    $sequence = [LabPaste]::GetClipboardSequenceNumber()
    if ([System.Windows.Forms.Clipboard]::GetText() -cne $text) { throw 'focus' }
    if ($Html -and [System.Windows.Forms.Clipboard]::GetData('HTML Format') -cne $cf) { throw 'focus' }
    return $sequence
}

function Assert-Context($Session) {
    if ([LabPaste]::GetForegroundWindow() -ne $Session.Handle) { throw 'focus' }
    if ($Session.Tab) { Assert-ActiveTab $Session.Tab }
    if ($Session.ParentPage) {
        if ($Session.ParentPage.Current.IsOffscreen -or (Read-Value $Session.ParentPage) -cne $Session.Entry) { throw 'page' }
        $frame = Get-BilibiliArticleFrame $Session.ParentPage
        if (!$frame -or ![System.Windows.Automation.Automation]::Compare($frame,$Session.Doc)) { throw 'page' }
    }
    if ((Read-Value $Session.Doc) -cne $Session.Url -or $Session.Doc.Current.IsOffscreen) { throw 'page' }
}

function Send-PostField($Session, $Job, $Field, [bool]$Title) {
    Assert-Context $Session
    Assert-Empty $Field $Job.platform $Title
    $Field.SetFocus()
    $limit = [DateTime]::UtcNow.AddSeconds(2)
    while (!$Field.Current.HasKeyboardFocus -and [DateTime]::UtcNow -lt $limit) {
        Start-Sleep -Milliseconds 40
    }
    Assert-Context $Session
    if (!$Field.Current.HasKeyboardFocus -or ![System.Windows.Automation.Automation]::Compare($Field, $AE::FocusedElement)) { throw 'focus' }
    Assert-Empty $Field $Job.platform $Title
    if ($Title) { $sequence = Set-PostClipboard $Job.title '' }
    else { $sequence = Set-PostClipboard $Job.plain $Job.html }
    $pair = Find-Fields $Session.Doc $Job
    if (!$pair) { throw 'editor' }
    $target = if ($Title) { $pair.Title } else { $pair.Body }
    if (![System.Windows.Automation.Automation]::Compare($Field,$target)) { throw 'focus' }
    if ($Title) { Assert-Empty $pair.Body $Job.platform $false }
    elseif ($pair.Title -and !(Test-Title $pair.Title $Job.title)) { throw 'mismatch' }
    if ($Job.platform -eq 'bilibili-article') { Assert-BilibiliArticleCounter $Session.Doc }
    Assert-Context $Session
    Assert-Empty $Field $Job.platform $Title
    if (!$Field.Current.HasKeyboardFocus -or ![System.Windows.Automation.Automation]::Compare($Field, $AE::FocusedElement)) { throw 'focus' }
    if (!$Session.Started) { Assert-NoMedia $Session $Job $pair.Body }
    $Session.Started = $true
    [LabPaste]::PasteOnce($Session.Handle, $sequence)
}

. (Join-Path $PSScriptRoot 'media.ps1')

function Invoke-EditorText($Session, $Job) {
    Assert-Context $Session
    $pair = Find-Fields $Session.Doc $Job
    if (!$pair) { throw 'editor' }
    # 先确认所有控件均为空，再写第一个字段。
    Assert-Empty $pair.Body $Job.platform $false
    if ($pair.Title) { Assert-Empty $pair.Title $Job.platform $true }
    if ($Job.platform -eq 'bilibili-article') { Assert-BilibiliArticleCounter $Session.Doc }
    Assert-NoMedia $Session $Job $pair.Body
    if ($Job.title) {
        if (!$pair.Title) { throw 'editor' }
        Send-PostField $Session $Job $pair.Title $true
        Start-Sleep -Milliseconds 450
        Assert-Context $Session
        $pair = Find-Fields $Session.Doc $Job
        if (!$pair -or !(Test-Title $pair.Title $Job.title)) { throw 'mismatch' }
    }
    Send-PostField $Session $Job $pair.Body $false
    if ($Job.platform -eq 'heybox') {
        Wait-HeyboxReadback $Session $Job $pair
        return
    }
    if ($Job.platform -in @('bilibili','bilibili-article')) {
        Wait-BilibiliReadback $Session $Job
        return
    }
    if ($Job.platform -eq 'x') {
        Wait-XReadback $Session $Job
        return
    }
    Start-Sleep -Milliseconds 650
    Assert-Context $Session
    $pair = Find-Fields $Session.Doc $Job
    if (!$pair -or !(Test-Title $pair.Title $Job.title) -or !(Test-Body $pair.Body $Job)) { throw 'mismatch' }
}
