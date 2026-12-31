# 动态编辑器保留空框的零宽前缀，并在粘贴后补一个空格和段尾换行。
function Test-BilibiliDynamic($Field, [string]$Expected) {
    $wanted = $Expected -replace '\r\n?', "`n"
    $text = [string](Read-Text $Field) -replace '\r\n?', "`n"
    $value = [string](Read-Value $Field) -replace '\r\n?', "`n"
    if ($value.Length -and !$value.Equals($wanted)) { return $false }
    if ($text.Equals($wanted)) { return $true }
    $padded = [string][char]0x200b + $wanted + " `n"
    if (!$text.Equals($padded)) { return $false }
    $nodes = @(Find-Controls $Field Text)
    if ($nodes.Count -ne 1) { return $false }
    $label = [string]$nodes[0].Current.Name -replace '\r\n?', "`n"
    return $label.Equals($padded)
}

function Get-BilibiliArticleFrame($Page) {
    # 投稿页中的草稿箱和新稿使用不同的内嵌文档。禁止带稿件参数的地址。
    $frames = @(Find-Controls $Page Document | Where-Object {
        !$_.Current.IsOffscreen -and (Read-Value $_) -cmatch '^https://member\.bilibili\.com/york/read-editor\??\z'
    })
    if ($frames.Count -eq 1) { return $frames[0] }
}

function Assert-BilibiliArticleCounter($Doc) {
    $counts = @(Find-Controls $Doc Text | Where-Object { $_.Current.Name -cmatch '^[0-9]+/100000\z' })
    if ($counts.Count -ne 1 -or $counts[0].Current.Name -cne '0/100000') { throw 'occupied' }
}

# 编辑器重排、生成列表编号时，控件和读值可能暂时变化。只复核，不再次粘贴。
function Wait-BilibiliReadback($Session, $Job) {
    foreach ($delay in @(500, 600, 900)) {
        Start-Sleep -Milliseconds $delay
        Assert-Context $Session
        try {
            $pair = Find-Fields $Session.Doc $Job
            if (!$pair -or !(Test-Title $pair.Title $Job.title)) { continue }
            if (Test-Body $pair.Body $Job) {
                Assert-Context $Session
                return
            }
        } catch {
            if ($_.Exception.Message -ne 'editor' -and
                $_.Exception.GetBaseException().GetType().FullName -ne 'System.Windows.Automation.ElementNotAvailableException') {
                throw
            }
        }
    }
    throw 'mismatch'
}

function Test-BilibiliArticleEmpty([bool]$Title, [string]$Text, [string]$Value, $Children) {
    if ($Title) {
        return !$Value.Length -and !$Children.Count -and (!$Text.Length -or $Text.Equals([string][char]0xfffc))
    }
    if (!$Text.Equals($Value)) { return $false }
    if (!$Text.Length -and !$Children.Count) { return $true }
    if ($Text.Equals("请输入正文`n")) {
        if ($Children.Count -ne 2 -or $Children[0].Current.ControlType -ne [System.Windows.Automation.ControlType]::Text -or
            !$Children[0].Current.Name.Equals('请输入正文')) { return $false }
    } elseif (!$Text.Equals("`n") -or $Children.Count -ne 1) { return $false }
    $last = $Children[$Children.Count - 1].Current
    return $last.ControlType -eq [System.Windows.Automation.ControlType]::Text -and
        $last.Name.Equals("`n") -and $last.ClassName -ceq 'ProseMirror-trailingBreak'
}
