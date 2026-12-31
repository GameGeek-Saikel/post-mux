# 离线模拟 Discord 输入框，不启动浏览器或访问剪贴板。
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
. (Join-Path $PSScriptRoot '../../scripts/windows-fill/controls.ps1')
function Read-Text($Field) { $Field.Text }
function Read-Value($Field) { $Field.Value }
function Find-Controls($Field,$Kind) { $Field.Nodes[$Kind] }

$bom = [string][char]0xfeff
$obj = [string][char]0xfffc
$br = @{Current=@{Name="`n"; ControlType=[System.Windows.Automation.ControlType]::Text}}
$pad = @{Current=@{Name=$bom; ControlType=[System.Windows.Automation.ControlType]::Text}}
function Assert-DiscordBlank($Raw, $Value, $Nodes, $Result) {
    $field = [pscustomobject]@{Text=$Raw; Value=$Value; Children=$Nodes; Current=@{IsOffscreen=$false}}
    $field | Add-Member ScriptMethod FindAll { return ,$this.Children }
    $actual = 'empty'
    try { Assert-Empty $field 'discord' $false } catch { $actual = $_.Exception.Message }
    if ($actual -ne $Result) { throw "Expected $Result, got $actual" }
}
Assert-DiscordBlank '' '' @() 'empty'
Assert-DiscordBlank "$bom`n" "$bom`n" @($pad,$br) 'empty'
Assert-DiscordBlank "$bom`n" "$bom`n" @($br,$pad) 'occupied'
Assert-DiscordBlank "$bom`n" '' @($pad,$br) 'occupied'
Assert-DiscordBlank "`n`n" "`n`n" @($br,$br) 'occupied'
Assert-DiscordBlank ' ' ' ' @() 'occupied'
Assert-DiscordBlank '旧稿' '旧稿' @() 'occupied'

$job = @{platform='discord'; plain="**标题**`n`n> 按 E`n`n🎮 试玩"}
$quote = @{Current=@{LocalizedControlType='引用标记'}; Nodes=@{Text=@(@{Current=@{Name='按 E'}})}}
$emoji = @{Current=@{ClassName='emoji';Name=':video_game:'}}
$raw = "**标题**`n$bom`n按 E`n$bom`n$bom`n$obj`n:video_game:`n$bom`n 试玩"
$body = @{Text=$raw;Value=$raw.Replace($obj,'');Nodes=@{Group=@($quote);Image=@($emoji)}}
if (!(Test-Body $body $job)) { throw 'Discord readback rejected' }
foreach ($bad in @($raw.Replace('按 E','按E'),$raw.Replace("$bom`n按 E","按 E`n$bom"),$raw.Replace(' 试玩','试玩'),$raw.Replace(':video_game:',':x:'))) {
    $body.Text=$bad
    if (Test-Body $body $job) { throw 'Discord text mismatch accepted' }
    $body.Text=$raw
    $body.Value=$bad.Replace($obj,'')
    if (Test-Body $body $job) { throw 'Discord value mismatch accepted' }
    $body.Value=$raw.Replace($obj,'')
}
$emoji.Current.Name=':x:'
if (Test-Body $body $job) { throw 'Wrong emoji accepted' }
$emoji.Current.Name=':video_game:'
$body.Nodes.Group=@()
if (Test-Body $body $job) { throw 'Missing quote accepted' }
'Discord readback checks passed'
