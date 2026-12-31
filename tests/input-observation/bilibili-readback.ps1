# 仅使用模拟节点，不读取桌面或剪贴板。
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
. (Join-Path $PSScriptRoot '../../scripts/windows-fill/controls.ps1')
function Read-Text($Field) { $Field.Text }
function Read-Value($Field) { $Field.Value }
function Find-Controls($Field, $Kind) { $Field.Nodes }
function New-Label([string]$Text, [string]$Class = '') {
    return @{Current=@{Name=$Text; ClassName=$Class; ControlType=[System.Windows.Automation.ControlType]::Text}}
}
function Assert-Rejected($Action, $Reason) {
    try { & $Action; throw 'Expected rejection' }
    catch { if ($_.Exception.Message -ne $Reason) { throw } }
}

$prefix = [string][char]0x200b
$draft = "第一段 🎮`n`n第二段 E`n• 观察 "
$padded = $prefix + $draft + " `n"
$dynamic = @{Text=$padded; Value=''; Nodes=@((New-Label $padded.Replace("`n","`r`n")))}
if (!(Test-BilibiliDynamic $dynamic $draft)) { throw 'Dynamic padding' }
foreach ($bad in @($draft.TrimEnd(), $draft.Replace("`n`n","`n"), $draft.Replace('🎮',''), ($prefix + $draft))) {
    if (Test-BilibiliDynamic $dynamic $bad) { throw 'Changed text accepted' }
}
$dynamic.Nodes = @((New-Label $draft))
if (Test-BilibiliDynamic $dynamic $draft) { throw 'Disagreeing nodes accepted' }
$hint = New-Label '请输入正文'
$br = New-Label "`n" 'ProseMirror-trailingBreak'
$blank = "请输入正文`n"
if (!(Test-BilibiliArticleEmpty $false $blank $blank @($hint, $br))) { throw 'Placeholder rejected' }
if (Test-BilibiliArticleEmpty $false $blank $blank @($hint, $hint)) { throw 'Fake placeholder accepted' }
if (Test-BilibiliArticleEmpty $true '旧标题' '旧标题' @()) { throw 'Overwrote title' }
Assert-BilibiliArticleCounter @{Nodes=@((New-Label '0/100000'))}
Assert-Rejected { Assert-BilibiliArticleCounter @{Nodes=@((New-Label '1/100000'))} } 'occupied'
Assert-Rejected { Assert-BilibiliArticleCounter @{Nodes=@()} } 'occupied'
$frame = @{Value='https://member.bilibili.com/york/read-editor?'; Current=@{IsOffscreen=$false}}
if (!(Get-BilibiliArticleFrame @{Nodes=@($frame)})) { throw 'New frame rejected' }
if (Get-BilibiliArticleFrame @{Nodes=@($frame,$frame)}) { throw 'Duplicate frames accepted' }
$frame.Value += 'id=1'
if (Get-BilibiliArticleFrame @{Nodes=@($frame)}) { throw 'Existing draft accepted' }

$reddit = "笔记`n1. 按 E`n2. 第二项`n• 试玩 🎮"
$redditJob = @{platform='reddit'; html='<p>笔记</p>'; articleText=$reddit}
if (!(Test-Body @{Text=$reddit; Value=$reddit} $redditJob)) { throw 'Reddit mismatch' }
foreach ($bad in @($reddit.Replace('2.', '3.'), $reddit.Replace('• ', ''), $reddit.Replace('按 E','按E'), $reddit.Replace("`n",' '))) {
    if (Test-Body @{Text=$bad; Value=$bad} $redditJob) { throw 'Damaged Reddit post accepted' }
    if (Test-Body @{Text=$reddit; Value=$bad} $redditJob) { throw 'Conflicting Reddit values accepted' }
}

$article = "笔记`n1.`n第一项`n2.`n第二项`n完整网址 https://example.org/"
$job = @{platform='bilibili-article'; title='标题'; html='<p>笔记</p>'; articleText=$article}
$body = @{Text=$article; Value=$article}
if (!(Test-Body $body $job)) { throw 'Article mismatch' }
foreach ($bad in @($article.Replace('2.','3.'), $article.Replace(' https://example.org/',''), $article.Replace("`n",' '))) {
    $body.Text=$bad
    if (Test-Body $body $job) { throw 'Damaged article accepted' }
}
function Start-Sleep($Milliseconds) { $script:reads++ }
function Assert-Context($Session) { if (!$Session.Focused) { throw 'focus' } }
function Find-Fields($Doc, $Job) {
    if ($script:reads -eq 1) { return }
    if ($script:reads -eq 2) { return @{Title=@{Value=$Job.title};Body=@{Text='';Value=''}} }
    return @{Title=@{Value=$Job.title};Body=$body}
}
$session = @{Focused=$true}
$script:reads=0
Assert-Rejected { Wait-BilibiliReadback $session $job } 'mismatch'
$body.Text=$article
$script:reads=0
Wait-BilibiliReadback $session $job
if ($script:reads -ne 3) { throw 'Missing readback retry' }
$session.Focused=$false
$script:reads=0
Assert-Rejected { Wait-BilibiliReadback $session $job } 'focus'
if ($script:reads -ne 1) { throw 'Did not stop on focus loss' }
'Bilibili readback checks passed'
