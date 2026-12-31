$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../../scripts/windows-fill/tabs.ps1')
$first = @{Id='1';Selected=$false}
$second = @{Id='2';Selected=$false}
$third = @{Id='3';Selected=$true}
function Assert-TabResult($Before, $After, $Expected) {
    try { $actual = (Get-AddedTab $Before $After).Id }
    catch { $actual = $_.Exception.Message }
    if ($actual -ne $Expected) { throw "Unexpected selection: $actual, expected $Expected" }
}
Assert-TabResult @() @($third) '3'
Assert-TabResult @('1','2') @($second,$third,$first) '3'
Assert-TabResult @('1') @($first) $null
Assert-TabResult @('3') @($first,$third) $null
Assert-TabResult @('1') @($first,$second,$third) 'window'
Assert-TabResult @('1','2') @($first,$first,$third) 'window'
Assert-TabResult @('1') @($second,$third) 'window'
'Tab identity checks passed'
