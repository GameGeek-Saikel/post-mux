# 只允许调用已识别的编辑工具和当前 Edge 拥有的系统“打开”按钮。
function Invoke-UploadControl($Session, $Kind, $Names) {
    Assert-Context $Session
    $targets = @(Find-Controls $Session.Doc $Kind | Where-Object {
        $_.Current.Name -cin $Names -and $_.Current.IsEnabled
    })
    if ($targets.Count -ne 1) { throw 'media' }
    if ($targets[0].Current.IsOffscreen) {
        Assert-Context $Session
        $targets[0].GetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern).ScrollIntoView()
        Start-Sleep -Milliseconds 500
        Assert-Context $Session
        if ($targets[0].Current.IsOffscreen) { throw 'media' }
    }
    if ($Kind -eq 'Button' -and $Names -contains '点击在下方添加') {
        $menu = $targets[0].GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern)
        Assert-Context $Session
        $menu.Expand()
        Start-Sleep -Milliseconds 600
        return
    }
    $action = $targets[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
    Assert-Context $Session
    if ($targets[0].Current.Name -cnotin $Names) { throw 'media' }
    $action.Invoke()
    Start-Sleep -Milliseconds 550
}

function Assert-FileChooser($Session, $Dialog) {
    $handle = [IntPtr]$Dialog.Current.NativeWindowHandle
    if ([LabPaste]::GetForegroundWindow() -ne $handle -or [LabPaste]::GetWindow($handle,4) -ne $Session.Handle -or
        (Get-Process -Id $Dialog.Current.ProcessId).Path -ine ($edgePath) -or $Dialog.Current.ClassName -ne '#32770' -or
        $Dialog.Current.Name -notin @('打开','開啟','Open')) { throw 'media' }
    Assert-ActiveTab $Session.Tab
    if ((Read-Value $Session.Doc) -cne $Session.Url) { throw 'page' }
}

function Select-PostFile($Session, $File) {
    for ($i=0; $i -lt 25 -and [LabPaste]::GetForegroundWindow() -eq $Session.Handle; $i++) {
        Start-Sleep -Milliseconds 120
    }
    $dialog = $AE::FromHandle([LabPaste]::GetForegroundWindow())
    Assert-FileChooser $Session $dialog
    $controls = $dialog.FindAll($Tree,[System.Windows.Automation.Condition]::TrueCondition)
    $boxes = @($controls | Where-Object { $_.Current.AutomationId -eq '1148' -and $_.Current.ClassName -eq 'Edit' })
    $open = @($controls | Where-Object { $_.Current.AutomationId -eq '1' -and $_.Current.ClassName -eq 'Button' -and $_.Current.Name -match '^(打开|Open|開啟)(\(&?O\))?$' })
    if ($boxes.Count -ne 1 -or $open.Count -ne 1) { throw 'media' }
    Assert-FileChooser $Session $dialog
    [LabPaste]::ChooseFile($Session.Handle,$dialog.Current.NativeWindowHandle,$boxes[0].Current.NativeWindowHandle,$open[0].Current.NativeWindowHandle,$File.path)
    Start-Sleep -Milliseconds 900
    Assert-Context $Session
}

function Invoke-PhotoInput($Session, $ClassName) {
    Assert-Context $Session
    $picker = @(Find-Controls $Session.Doc Group | Where-Object {
        $_.Current.ClassName -ceq $ClassName -and !$_.Current.IsOffscreen -and $_.Current.IsEnabled
    })
    if ($picker.Count -ne 1) { throw 'media' }
    $action = $picker[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
    Assert-Context $Session
    if ($picker[0].Current.ClassName -cne $ClassName) { throw 'media' }
    $action.Invoke()
    Start-Sleep -Milliseconds 700
}
