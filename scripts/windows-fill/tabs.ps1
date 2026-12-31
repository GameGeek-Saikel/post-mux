# 只比较浏览器标签的运行时标识，不读取其他标签的标题或网址。
function Get-BrowserTabs($Window) {
    foreach ($tab in (Find-Controls $Window TabItem)) {
        # 网页也能暴露 TabItem。排除 Document 内的控件。
        $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
        $parent = $walker.GetParent($tab)
        while ($parent -and $parent.Current.NativeWindowHandle -ne $Window.Current.NativeWindowHandle) {
            if ($parent.Current.ControlType -eq [System.Windows.Automation.ControlType]::Document) { $parent = $null; break }
            $parent = $walker.GetParent($parent)
        }
        if (!$parent -or $parent.Current.NativeWindowHandle -ne $Window.Current.NativeWindowHandle) { continue }
        $pattern = $null
        if (!$tab.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pattern)) { continue }
        $id = $tab.GetRuntimeId() -join '.'
        if (!$id) { throw 'window' }
        [pscustomobject]@{ Id=$id; Selected=$pattern.Current.IsSelected; Element=$tab }
    }
}

function Get-AddedTab($Before, $After) {
    if ($After.Count -eq $Before.Count) { return }
    if ($After.Count -ne $Before.Count + 1) { throw 'window' }
    $seen = @{}
    $added = $null
    foreach ($tab in $After) {
        if (!$tab.Id -or $seen.ContainsKey($tab.Id)) { throw 'window' }
        $seen[$tab.Id] = $true
        if ($tab.Id -notin $Before) {
            if ($added) { throw 'window' }
            $added = $tab
        }
    }
    if ($added.Selected -and @($After | Where-Object Selected).Count -eq 1) { return $added }
}

function Assert-ActiveTab($Tab) {
    $selection = $null
    if (!$Tab.Element.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$selection) -or
        !$selection.Current.IsSelected -or ($Tab.Element.GetRuntimeId() -join '.') -cne $Tab.Id) { throw 'window' }
}
