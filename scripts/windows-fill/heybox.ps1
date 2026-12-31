function Get-HeyboxEditors($Doc) {
    Find-Controls $Doc Group | Where-Object {
        $_.Current.ClassName -cmatch '^ProseMirror hb-editor(?: ProseMirror-focused)?\z' -and $_.Current.IsKeyboardFocusable
    }
}

function Test-HeyboxEmpty([string]$Text, [string]$Value, $Children) {
    if ($Value.Length) { return $false }
    if (!$Children.Count) { return !$Text.Length }
    if (!$Text.Equals("`n") -or $Children.Count -ne 1) { return $false }
    $node = $Children[0].Current
    return $node.ControlType -eq [System.Windows.Automation.ControlType]::Text -and
        $node.Name.Equals("`n") -and $node.ClassName -ceq 'ProseMirror-trailingBreak'
}

function Test-HeyboxBody($Field, [string]$Expected) {
    $wanted = $Expected -replace '\r\n?', "`n"
    $text = [string](Read-Text $Field) -replace '\r\n?', "`n"
    $value = [string](Read-Value $Field) -replace '\r\n?', "`n"
    # 整框读数略过空段落。只在空行位置有独立的换行节点时才接受这种读数。
    $lines = $wanted.Split([char]10)
    $nodes = @(Find-Controls $Field Text)
    if ($nodes.Count -ne $lines.Length) { return $false }
    for ($i = 0; $i -lt $lines.Length; $i++) {
        $node = $nodes[$i].Current
        if (!$lines[$i].Length) {
            if ($node.ClassName -cne 'ProseMirror-trailingBreak' -or !$node.Name.Equals("`n")) { return $false }
        } elseif (!$node.Name.Equals($lines[$i])) { return $false }
    }
    $visible = ($lines | Where-Object { $_.Length }) -join "`n"
    return ($text.Equals($wanted) -or $text.Equals($visible)) -and
        (!$value.Length -or $value.Equals($wanted) -or $value.Equals($visible))
}

function Wait-HeyboxReadback($Session, $Job, $Pair) {
    # 粘贴长文后正文框会向上滚动。写入前用上下布局区分控件，写入后只认原控件。
    foreach ($delay in @(500, 600, 900)) {
        Start-Sleep -Milliseconds $delay
        Assert-Context $Session
        $boxes = @(Get-HeyboxEditors $Session.Doc)
        if ($boxes.Count -ne 2 -or
            ![System.Windows.Automation.Automation]::Compare($boxes[0],$Pair.Title) -or
            ![System.Windows.Automation.Automation]::Compare($boxes[1],$Pair.Body)) { continue }
        if ((Test-Title $Pair.Title $Job.title) -and (Test-HeyboxBody $Pair.Body $Job.plain)) {
            Assert-Context $Session
            return
        }
    }
    throw 'mismatch'
}
