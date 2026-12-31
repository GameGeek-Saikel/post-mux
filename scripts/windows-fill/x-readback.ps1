function Compare-XText([string]$Expected, [string]$Text, [string]$Value, [int]$BlankBlocks = -1) {
    $wanted = $Expected -replace '\r\n?', "`n"
    $seen = @($Text, $Value) | ForEach-Object { $_ -replace '\r\n?', "`n" }
    $nonempty = @($seen | Where-Object { $_.Length -gt 0 })
    if (!@($nonempty | Where-Object { !$_.Equals("`n") }).Count) { return 'x-empty' }
    # 浏览器可能把空段落的 br 和两侧的段落边界分别计为换行。
    $lines = $wanted.Split([char]10)
    $empty = 0
    for ($i = 0; $i -lt $lines.Length; $i++) {
        if ($lines[$i].Length -eq 0) {
            $empty++
            $lines[$i] = "`n"
        }
    }
    $rendered = $lines -join "`n"
    if ($BlankBlocks -ge 0 -and $BlankBlocks -ne $empty) { return 'x-lines' }
    # TextPattern 和 ValuePattern 可分别报告两种表示。不能让一路成功掩盖另一路的差异。
    $result = 'filled'
    foreach ($part in $nonempty) {
        if ($part.Equals($wanted) -or ($BlankBlocks -eq $empty -and $part.Equals($rendered))) { continue }
        if ($part.Contains([string][char]0xfffc)) { return 'x-object' }
        if (!$part.Replace("`n",'').Equals($wanted.Replace("`n",''))) { return 'mismatch' }
        $result = 'x-lines'
    }
    return $result
}

function Get-XReadback($Field, [string]$Expected) {
    $text = [string](Read-Text $Field) -replace '\r\n?', "`n"
    $value = [string](Read-Value $Field) -replace '\r\n?', "`n"
    $labels = @(Find-Controls $Field Text | ForEach-Object {
        ([string]$_.Current.Name) -replace '\r\n?', "`n"
    })
    $count = @($labels | Where-Object { !$_.Length -or $_.Equals("`n") }).Count
    if (!$count) { $count = -1 }
    $result = Compare-XText $Expected $text $value $count

    # Edge UIA 有时只返回空段落的 LF。只有两路读数一致，且独立换行节点
    # 与段间空行一一对应时才能还原。混合换行同时验证每个非空行及空行位置。
    $wanted = $Expected -replace '\r\n?', "`n"
    if ($result -ne 'x-lines' -or $count -lt 1 -or !$text.Equals($value) -or
        $wanted -match '^\n|\n$|\n\n\n' -or !$text.Equals($wanted.Replace("`n`n", "`n"))) {
        return $result
    }
    $restored = [Text.StringBuilder]::new()
    foreach ($label in $labels) {
        if ($label.Equals("`n")) { [void]$restored.Append("`n`n") }
        elseif (!$label.Length -or $label.Contains("`n")) { return $result }
        else { [void]$restored.Append($label) }
    }
    $segments = ($wanted -split "`n`n" | ForEach-Object { $_.Replace("`n", "") }) -join "`n`n"
    if ($restored.ToString().Equals($segments)) { return 'filled' }
    return $result
}

function Wait-XReadback($Session, $Job) {
    # X 可能重建撰写框。只重读同一窗口的结果，不重复发送按键。
    foreach ($delay in @(400, 400, 800)) {
        Start-Sleep -Milliseconds $delay
        Assert-Context $Session
        $status = 'x-unavailable'
        try {
            $current = Find-Fields $Session.Doc $Job
            if (!$current) { continue }
            $status = Get-XReadback $current.Body $Job.plain
        } catch {
            if ($_.Exception.Message -ne 'editor' -and
                $_.Exception.GetBaseException().GetType().FullName -ne 'System.Windows.Automation.ElementNotAvailableException') {
                throw
            }
        }
        if ($status -eq 'filled') { return }
    }
    throw $status
}
