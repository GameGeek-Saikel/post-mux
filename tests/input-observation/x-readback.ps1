# 只使用离线文本样本，不打开浏览器、不读写剪贴板。
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
. (Join-Path $PSScriptRoot '../../scripts/windows-fill/controls.ps1')
function Read-Text($Field) {
    if ($Field.MissingPattern) { throw 'editor' }
    $Field.Text
}
function Read-Value($Field) { $Field.Value }
function Find-Controls($Field,$Kind) {
    if ($Kind -ne 'Text') { throw 'Unexpected query' }
    foreach ($label in $Field.Labels) { [pscustomobject]@{Current=@{Name=$label}} }
}
function Assert-XEmptyCheck([string]$Text, [string]$Value, $Children, [string]$Expected, [bool]$Hidden = $false) {
    $mock = [pscustomobject]@{
        Text=$Text; Value=$Value; Children=$Children
        Current=@{IsOffscreen=$Hidden; ClassName='public-DraftEditor-content'}
    }
    $mock | Add-Member ScriptMethod FindAll { return ,$this.Children }
    $result = 'empty'
    try { Assert-Empty $mock 'x' $false } catch { $result = $_.Exception.Message }
    if ($result -ne $Expected) { throw "Blank check expected $Expected, got $result" }
}
$br = @{Current=@{Name="`n"; ControlType=[System.Windows.Automation.ControlType]::Text}}
Assert-XEmptyCheck '' '' @() 'empty'
Assert-XEmptyCheck "`n" "`n" @($br) 'empty'
Assert-XEmptyCheck "`n" "`n" @($br,$br) 'occupied'
Assert-XEmptyCheck "`n" '' @() 'occupied'
Assert-XEmptyCheck ' ' ' ' @() 'occupied'
Assert-XEmptyCheck "What's happening?" "What's happening?" @() 'occupied'
Assert-XEmptyCheck '有什么新鲜事？' '有什么新鲜事？' @() 'occupied'
Assert-XEmptyCheck '' '' @() 'editor' $true

function Assert-Readback($expected, $observed, $wanted, $empty = -1) {
    $result = Compare-XText $expected $observed $observed $empty
    if ($result -ne $wanted) { throw "Expected $wanted, got $result" }
}

# X 手动粘贴样本。画面上五行，整框字符串在两处段间各返回三个换行。
$a = '第一段：仓库门口 🎮'
$b = '第二段：按下 E 会发生什么？'
$c = '第三段：只改一处。'
$plain = @($a, '', $b, '', $c) -join "`n"
$rendered = @($a, "`n", $b, "`n", $c) -join "`n"
$sample = @{ Text=$rendered; Value=$rendered; Labels=@('第一段：仓库门口 ', '🎮', "`n", $b, "`n", $c) }
if ((Get-XReadback $sample $plain) -ne 'filled') { throw 'Unexpected result for the X sample' }
Assert-Readback $plain $plain 'filled'
Assert-Readback $plain ($plain.Replace("`n","`r`n")) 'filled'
Assert-Readback $plain $rendered 'filled' 2
Assert-Readback $plain $rendered 'x-lines' 1
Assert-Readback $plain $rendered 'x-lines' 3
Assert-Readback $plain $rendered 'x-lines'
Assert-Readback $plain ($plain.Replace("`n`n","`n")) 'x-lines'
Assert-Readback $plain ($plain + "`n") 'x-lines'
Assert-Readback $plain ($rendered.Replace('🎮','')) 'mismatch' 2
Assert-Readback $plain ($rendered.Replace(' E ','E')) 'mismatch' 2
Assert-Readback $plain ($rendered + '发生了什么事？') 'mismatch' 2
Assert-Readback $plain ($plain.Replace('🎮',[string][char]0xfffc)) 'x-object'
Assert-Readback $plain "`n" 'x-empty'
Assert-Readback "a`n`n`nb" "a`n`n`n`n`nb" 'filled' 2
Assert-Readback "a`n`nb`n`nc" "a`nb`n`n`n`n`nc" 'x-lines' 2
if ((Compare-XText $plain $plain $rendered 2) -ne 'filled') { throw 'Two valid representations' }
if ((Compare-XText $plain $rendered '' 2) -ne 'filled') { throw 'Optional ValuePattern' }
if ((Compare-XText $plain $plain ($rendered.Replace('🎮','')) 2) -ne 'mismatch') { throw 'Missing emoji in value' }
if ((Compare-XText $plain ($plain + '译文') $plain 2) -ne 'mismatch') { throw 'Unexpected translation in text' }
if ((Compare-XText $plain $plain ($plain + "`n") 2) -ne 'x-lines') { throw 'Mismatched trailing newline' }

# 真实 X 经 UIA 读回的结构。首段表情是单独的节点，两个段间各有一个 LF 节点。
$short = @($a, $b, $c) -join "`n"
$native = @{Text=$short; Value=$short; Labels=$sample.Labels}
if ((Get-XReadback $native $plain) -ne 'filled') { throw 'Native X paragraph readback' }
$native.Labels = @($a, "`r`n", $b, "`r`n", $c)
$native.Value = $short.Replace("`n", "`r`n")
if ((Get-XReadback $native $plain) -ne 'filled') { throw 'Native X CRLF readback' }
foreach ($badLabels in @(
    @($a, $b, $c),
    @($a, "`n", $b, $c),
    @('第一段：仓库门口 ', "`n", '🎮', $b, "`n", $c),
    @($a, "`n", $b, "`n", $c, "`n"),
    @($a, '', $b, '', $c),
    @($a, "`n", $b.Replace(' E ', 'E'), "`n", $c),
    @($a.Replace('🎮', ''), "`n", $b, "`n", $c),
    @($short)
)) {
    $native.Labels = $badLabels
    if ((Get-XReadback $native $plain) -ne 'x-lines') { throw 'Unverified paragraph boundaries' }
}
$native.Labels = $sample.Labels
$native.Value = $plain
if ((Get-XReadback $native $plain) -ne 'x-lines') { throw 'Conflicting patterns' }
$native.Value = $short
if ((Get-XReadback $native "$a`n$b`n`n$c") -ne 'x-lines') { throw 'Mixed breaks collapsed' }
if ((Get-XReadback $native "$a`n`n`n$b`n`n$c") -ne 'x-lines') { throw 'Extra blank line ignored' }

$mixed = @{Text="$a`n$b`n$c"; Value="$a`n$b`n$c"; Labels=@($a, "`n", $b, $c)}
if ((Get-XReadback $mixed "$a`n`n$b`n$c") -ne 'filled') { throw 'Mixed breaks' }
if ((Get-XReadback $mixed "$a`n$b`n`n$c") -ne 'x-lines') { throw 'Moved blank' }

# 重建控件后可以只读复查。失去焦点时立即停止。
function Start-Sleep($Milliseconds) { $script:reads++ }
function Assert-Context($Session) { if (!$Session.Focused) { throw 'focus' } }
function Find-Fields($Doc, $Job) {
    if ($script:reads -eq 1) { return }
    if ($script:reads -eq 2 -or $Doc.Stale) { return @{Body=@{MissingPattern=$true}} }
    return @{Body=$native}
}
$session = @{Doc=@{Stale=$false}; Focused=$true}
$job = @{plain=$plain}
$script:reads = 0
Wait-XReadback $session $job
if ($script:reads -ne 3) { throw 'Did not wait for editor' }
$session.Doc.Stale = $true
$script:reads = 0
try { Wait-XReadback $session $job; throw 'Expected stale editor' }
catch { if ($_.Exception.Message -ne 'x-unavailable' -or $script:reads -ne 3) { throw } }
$session.Focused = $false
$script:reads = 0
try { Wait-XReadback $session $job; throw 'Expected focus loss' }
catch { if ($_.Exception.Message -ne 'focus' -or $script:reads -ne 1) { throw } }
'X readback checks passed'
