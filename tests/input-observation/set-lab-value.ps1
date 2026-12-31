# Only operate on the empty, randomly named field of the test browser.
param(
    [Parameter(Mandatory)][int] $BrowserProcess,
    [Parameter(Mandatory)][ValidatePattern('^postmux-lab-[a-f0-9]{32}$')][string] $LabName,
    [Parameter(Mandatory)][string] $Hint,
    [switch] $Paste
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$browser = Get-Process -Id $BrowserProcess
if ($browser.ProcessName -ne 'msedge' -or $browser.MainWindowHandle -eq [IntPtr]::Zero) {
    throw 'Test Edge window unavailable.'
}
$window = [System.Windows.Automation.AutomationElement]::FromHandle($browser.MainWindowHandle)
if ($window.Current.ProcessId -ne $BrowserProcess -or !$window.Current.Name.Contains($LabName)) {
    throw 'The active document is not the expected lab.'
}
$condition = [System.Windows.Automation.PropertyCondition]::new(
    [System.Windows.Automation.AutomationElement]::NameProperty, $LabName
)
$nodes = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)
$fields = @($nodes | Where-Object {
    $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit
})
if ($fields.Count -ne 1) { throw "Expected one lab textbox, found $($fields.Count)." }
$field = $fields[0]
if (!$field.Current.IsEnabled -or $field.Current.IsPassword) { throw 'Not a test textbox.' }
$pattern = $null
if (!$field.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) {
    'no-value-pattern'
    exit 0
}
if ($pattern.Current.IsReadOnly) {
    'readonly'
    exit 0
}
$prior = $pattern.Current.Value
$hintOnly = $Hint -ne 'no-placeholder' -and $prior -ceq $Hint
if ((!$hintOnly -and ![string]::IsNullOrEmpty($prior)) -or !$window.Current.Name.Contains($LabName)) {
    throw "Not on an empty test field. Value length $($prior.Length)."
}
if ($Paste) {
    # SendInput targets the foreground queue. Never redirect focus to a different window.
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -Path (Join-Path $PSScriptRoot "../../scripts/windows-fill/Paste.cs")
    if ([LabPaste]::GetForegroundWindow() -ne $browser.MainWindowHandle) { throw 'Test browser is not active.' }
    $sequence = [LabPaste]::GetClipboardSequenceNumber()
    if ([System.Windows.Forms.Clipboard]::GetText() -cne 'PostMux-42') {
        throw 'Expected the fixed lab sample in the clipboard.'
    }
    $field.SetFocus()
    $limit = [DateTime]::UtcNow.AddSeconds(2)
    while (!$field.Current.HasKeyboardFocus -and [DateTime]::UtcNow -lt $limit) {
        Start-Sleep -Milliseconds 40
    }
    $focused = [System.Windows.Automation.AutomationElement]::FocusedElement
    $value = $pattern.Current.Value
    if (!$window.Current.Name.Contains($LabName) -or !$field.Current.HasKeyboardFocus -or
        ![System.Windows.Automation.Automation]::Compare($field, $focused) -or
        (![string]::IsNullOrEmpty($value) -and ($Hint -eq 'no-placeholder' -or $value -cne $Hint))) {
        throw 'Expected focus on the same empty lab field.'
    }
    [LabPaste]::PasteOnce($browser.MainWindowHandle, $sequence)
    'uia-focus-sendinput'
    exit 0
}
$pattern.SetValue('PostMux-42')
if ($hintOnly) { 'set-value-css-placeholder' } else { 'set-value' }
