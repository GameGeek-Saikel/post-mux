param([int]$BrowserProcess, [ValidatePattern('^http://127\.0\.0\.1:\d+/[0-9a-f-]{36}$')][string]$Url)
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = [Text.Encoding]::UTF8
. (Join-Path $PSScriptRoot '../../scripts/windows-fill/paste.ps1')
$job = [Console]::In.ReadToEnd() | ConvertFrom-Json
$edge = Get-Process -Id $BrowserProcess
if ($edge.ProcessName -ne 'msedge' -or $edge.MainWindowHandle -eq [IntPtr]::Zero) { throw 'Test Edge missing' }
$window = $AE::FromHandle($edge.MainWindowHandle)
$matchesFound = @(Find-Controls $window Document | Where-Object { (Read-Value $_) -ceq $Url })
if ($matchesFound.Count -ne 1 -or !$window.Current.Name.Contains(([uri]$Url).Segments[1])) { throw 'Wrong lab' }
if ([LabPaste]::GetForegroundWindow() -ne $edge.MainWindowHandle) {
    Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class TestWindow { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr handle); }'
    [void][TestWindow]::SetForegroundWindow($edge.MainWindowHandle)
    if ([LabPaste]::GetForegroundWindow() -ne $edge.MainWindowHandle) {
        # 只激活上方按浏览器进程和随机文档地址验证过的隔离测试窗口。
        $search = @(Find-Controls $matchesFound[0] Edit | Where-Object { $_.Current.Name -eq '搜索' })
        if ($search.Count -eq 1) { $search[0].SetFocus() }
    }
    Start-Sleep -Milliseconds 250
    if ([LabPaste]::GetForegroundWindow() -ne $edge.MainWindowHandle) {
        [Console]::Error.WriteLine("Waiting for local test window focus")
        $until = [DateTime]::UtcNow.AddSeconds(75)
        while ([LabPaste]::GetForegroundWindow() -ne $edge.MainWindowHandle -and [DateTime]::UtcNow -lt $until) {
            Start-Sleep -Milliseconds 250
        }
    }
}
$test = [pscustomobject]@{ Handle=$edge.MainWindowHandle; Doc=$matchesFound[0]; Url=$Url; Started=$false }
try {
    Invoke-EditorFill $test $job
    'filled'
} catch {
    if ($_.Exception.Message -in @('editor','occupied') -and !$test.Started) { $_.Exception.Message }
    else { throw }
}
