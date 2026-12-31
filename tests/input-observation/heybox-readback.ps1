# 模拟小黑盒的 UIA 节点，只做离线验证。
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
. (Join-Path $PSScriptRoot '../../scripts/windows-fill/controls.ps1')
function Read-Text($Field) { $Field.Text }
function Read-Value($Field) { $Field.Value }
function Find-Controls($Field,$Kind) { $Field.Nodes }
function New-Label([string]$Name,[string]$Class = '') {
    return @{Current=@{ControlType=[System.Windows.Automation.ControlType]::Text;Name=$Name;ClassName=$Class}}
}

$br = New-Label "`n" 'ProseMirror-trailingBreak'
if (!(Test-HeyboxEmpty "`n" '' @($br))) { throw 'Empty paragraph rejected' }
foreach ($bad in @('正文文案','填写标题',' ',[string][char]0x200b,[string][char]0xfffc,'旧稿')) {
    if (Test-HeyboxEmpty $bad '' @()) { throw 'Existing text accepted' }
}
if ((Test-HeyboxEmpty "`n" '' @($br,$br)) -or (Test-HeyboxEmpty "`n" '旧稿' @($br))) { throw 'Occupied editor accepted' }

$title = @{Current=@{ClassName='ProseMirror hb-editor ProseMirror-focused'};Text='测试标题';Value=''}
if (!(Test-Title $title '测试标题') -or (Test-Title $title "测试标题`n")) {throw 'Title mismatch'}
$a = New-Label '第一段 🎮'
$b = New-Label '1. 按 E'
$c = New-Label '2. 记录'
$d = New-Label '链接 https://example.org/'
$expected = "第一段 🎮`n`n1. 按 E`n2. 记录`n`n链接 https://example.org/"
$flat = $expected.Replace("`n`n","`n")
$field = @{Text=$flat;Value='';Nodes=@($a,$br,$b,$c,$br,$d)}
if (!(Test-HeyboxBody $field $expected)) { throw 'Correct blank paragraphs rejected' }
if (!(Test-HeyboxBody $field ($expected.Replace("`n","`r`n")))) {throw 'CRLF mismatch'}
foreach ($bad in @(
    @($a,$b,$c,$d),
    @($a,$b,$br,$c,$br,$d),
    @($a,$br,$b,$c,$br,$d,$br),
    @($a,$br,(New-Label '1. 按E'),$c,$br,$d),
    @((New-Label '第一段'),$br,$b,$c,$br,$d),
    @($a,$br,$b,$c,$br,(New-Label '链接')),
    @($a,(New-Label "`n"),$b,$c,$br,$d)
)) {
    $field.Nodes = $bad
    if (Test-HeyboxBody $field $expected) { throw 'Paragraph loss or change accepted' }
}
$field.Nodes = @($a,$br,$b,$c,$br,$d)
$field.Value = '另外一篇文章'
if (Test-HeyboxBody $field $expected) { throw 'Conflicting value accepted' }
'Heybox readback checks passed'
