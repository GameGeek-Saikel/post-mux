# 用 Windows UIA 的控件类型、可访问名称和样式类共同约束目标。未命中时不猜测。
$AE = [System.Windows.Automation.AutomationElement]
$Tree = [System.Windows.Automation.TreeScope]::Descendants

function Find-Controls($Parent, $Kind) {
    $condition = [System.Windows.Automation.PropertyCondition]::new(
        $AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::$Kind
    )
    $Parent.FindAll($Tree, $condition)
}

function Read-Value($Element) {
    $pattern = $null
    if ($Element.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$pattern)) {
        return $pattern.Current.Value
    }
    return ''
}

function Read-Text($Element) {
    $pattern = $null
    if (!$Element.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern, [ref]$pattern)) {
        throw 'editor'
    }
    return $pattern.DocumentRange.GetText(120000)
}

function Find-Fields($Doc, $Job) {
    $titles = @()
    $bodies = @()
    $edit = @(Find-Controls $Doc Edit | Where-Object { $_.Current.IsKeyboardFocusable -and !$_.Current.IsPassword })
    switch ($Job.platform) {
        'patreon' {
            $titles = @($edit | Where-Object {
                $_.Current.Name -in @('标题','標題','Title','Post title') -and $_.Current.ClassName -cmatch 'titleTextArea'
            })
            $bodies = @($edit | Where-Object {
                $_.Current.ClassName -cmatch '\bProseMirror\b' -and $_.Current.ClassName -cmatch '\bremirror-editor\b'
            })
        }
        'afdian' {
            $titles = @($edit | Where-Object { $_.Current.ClassName -cmatch '(^| )tit-input( |$)' })
            $bodies = @(Find-Controls $Doc Group | Where-Object { $_.Current.ClassName -ceq 'fr-element fr-view' })
        }
        'bilibili' {
            $titles = @($edit | Where-Object { $_.Current.ClassName -cmatch '\bbili-dyn-publishing__title__input\b' })
            $bodies = @(Find-Controls $Doc Group | Where-Object {
                $_.Current.ClassName -cmatch '(^| )bili-rich-textarea__inner( |$)' -and $_.Current.IsKeyboardFocusable
            })
        }
        'bilibili-article' {
            $titles = @($edit | Where-Object {
                $_.Current.ClassName -ceq 'title-input__inner' -and $_.Current.Name -ceq '请输入标题（建议30字以内）'
            })
            $bodies = @($edit | Where-Object {
                $_.Current.ClassName -cmatch '^tiptap ProseMirror eva3-editor(?: ProseMirror-focused)?\z'
            })
        }
        'heybox' {
            $boxes = @(Get-HeyboxEditors $Doc)
            if ($boxes.Count -ne 2) { return }
            # 两个控件同名，必须同时满足文档顺序与上下布局。
            $top = $boxes[0].Current.BoundingRectangle
            $bottom = $boxes[1].Current.BoundingRectangle
            if ($top.IsEmpty -or $bottom.IsEmpty -or $top.Bottom -gt $bottom.Top -or $top.Height -ge $bottom.Height) { return }
            $titles = @($boxes[0])
            $bodies = @($boxes[1])
        }
        'x' {
            $bodies = @($edit | Where-Object {
                $_.Current.ClassName -cmatch '\bpublic-DraftEditor-content\b' -and
                $_.Current.Name -in @('Post text','Tweet text','帖子文本','帖子正文','推文文本','貼文文字','贴文文字')
            })
        }
        'reddit' {
            $titles = @($edit | Where-Object {
                $_.Current.Name -in @('标题','標題','Title') -and $_.Current.ClassName -cmatch '\btext-title-3\b'
            })
            $bodies = @($edit | Where-Object {
                $label = $_.Current.Name
                if ($Job.format -eq 'markdown') {
                    $label -match 'Markdown' -and $label -match '正文|body|text'
                } else {
                    $label -in @('帖子正文字段','Body text','Post body','Post body text field','Post body field','貼文內文欄位') -and
                        $_.Current.ClassName -cmatch '\bresize-y\b'
                }
            })
        }
        'discord' {
            $bodies = @($edit | Where-Object {
                $_.Current.ClassName -cmatch '\bslateTextArea_' -and
                $_.Current.Name -match '^(给 #.+ 发消息|傳送訊息至 #.+|Message #.+)$'
            })
        }
        default { throw 'page' }
    }
    $needsTitle = $Job.platform -notin @('x','discord')
    if ($bodies.Count -ne 1 -or $titles.Count -ne [int]$needsTitle) { return }
    foreach ($e in ($titles + $bodies)) {
        $p = $e.Current
        if ($p.IsPassword -or !$p.IsEnabled -or !$p.IsKeyboardFocusable -or $p.BoundingRectangle.IsEmpty) { return }
        $v = $null
        if ($e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$v) -and $v.Current.IsReadOnly) { return }
    }
    return [pscustomobject]@{Title=$titles[0]; Body=$bodies[0]}
}

function Test-EditorPadding($Platform, $ClassName, [string]$Value, [string]$Text, $Children) {
    # 仅匹配空编辑器自带的节点，不对已有稿件 Trim 或删除零宽字符。
    $lf = "`n"
    $zws = [string][char]0x200b
    $bom = [string][char]0xfeff
    $hint = '有什么想和大家分享的？'
    switch ($Platform) {
        'bilibili' {
            if ($ClassName -cnotmatch '(^| )empty( |$)' -or $Value.Length) { return $false }
            $allowed = @(($hint + $lf + $zws + $lf), ($zws + $lf))
            $labels = @($hint, ($zws + $lf), $zws, $lf)
        }
        'discord' {
            if (!$Text.Equals($Value)) { return $false }
            $allowed = @(($bom + $lf), $lf)
            $labels = @($bom, $lf)
        }
        { $_ -in @('reddit','x') } {
            if (!$Text.Equals($Value)) { return $false }
            $allowed = @($lf)
            $labels = @($lf)
        }
        default { return $false }
    }
    if ([Array]::IndexOf($allowed,$Text) -lt 0) { return $false }
    foreach ($node in $Children) {
        if ($node.Current.ControlType -ne [System.Windows.Automation.ControlType]::Text -or
            [Array]::IndexOf($labels,$node.Current.Name) -lt 0) { return $false }
    }
    return $true
}

function Assert-Empty($Field, $Platform, [bool]$Title) {
    # 访问性树有时会将占位提示也作为 TextPattern 文本返回。
    $hints = switch ($Platform) {
        'patreon' { if ($Title) { '标题','標題','Title','Post title' } else { '开始撰写，或输入 @ 提及创作者','Start writing, or type @ to mention a creator' } }
        'afdian' { if ($Title) { '标题（选填，所有人可见）' } else { '写点什么...' } }
        'bilibili' { if ($Title) { '好的标题更容易获得支持，选填20字' } else { '有什么想和大家分享的？' } }
        'reddit' { if ($Title) { '标题','標題','Title' } else { '正文文本（可选）','Body text (optional)' } }
    }
    $value = [string](Read-Value $Field)
    $raw = [string](Read-Text $Field)
    # 部分 Edge 空白单框的 TextPattern 返回 aria-label。要求 ValuePattern 为空且没有子节点。
    if (!$Title -and $Platform -in @('discord','x') -and !$Field.Current.IsOffscreen -and
        $raw.Length -and !$value.Length -and $raw.Equals($Field.Current.Name)) {
        $vp = $null
        if ($Field.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$vp) -and
            !$Field.FindFirst($Tree,[System.Windows.Automation.Condition]::TrueCondition)) { return }
    }
    if ($Platform -eq 'discord') {
        if ($Title -or $Field.Current.IsOffscreen) { throw 'editor' }
        if ($raw.Length -gt 2 -or !$value.Equals($raw)) { throw 'occupied' }
        $nodes = $Field.FindAll($Tree,[System.Windows.Automation.Condition]::TrueCondition)
        if (!$raw.Length -and !$nodes.Count) { return }
        if ($nodes.Count -eq $raw.Length -and (Test-EditorPadding $Platform $Field.Current.ClassName $value $raw $nodes)) {
            for ($i = 0; $i -lt $nodes.Count; $i++) {
                if (!$nodes[$i].Current.Name.Equals([string]$raw[$i])) { throw 'occupied' }
            }
            return
        }
        throw 'occupied'
    }
    if ($Platform -eq 'heybox') {
        if ($Field.Current.IsOffscreen) { throw 'editor' }
        if ($raw.Length -gt 1) { throw 'occupied' }
        $children = $Field.FindAll($Tree,[System.Windows.Automation.Condition]::TrueCondition)
        if (!(Test-HeyboxEmpty $raw $value $children)) { throw 'occupied' }
        return
    }
    if ($Platform -eq 'bilibili-article') {
        if ($Field.Current.IsOffscreen) { throw 'editor' }
        if ($raw.Length -gt 6 -or $value.Length -gt 6) { throw 'occupied' }
        $children = $Field.FindAll($Tree,[System.Windows.Automation.Condition]::TrueCondition)
        if (!(Test-BilibiliArticleEmpty $Title $raw $value $children)) { throw 'occupied' }
        return
    }
    # X 的占位提示位于正文框外。正文恰好等于提示文字时也要保护它。
    if ($Platform -eq 'x') {
        if ($Title -or $Field.Current.IsOffscreen) { throw 'editor' }
        if ($raw.Length -gt 1 -or !$raw.Equals($value)) { throw 'occupied' }
        $children = $Field.FindAll($Tree,[System.Windows.Automation.Condition]::TrueCondition)
        if (!$raw.Length -and !$children.Count) { return }
        if ($children.Count -le 1 -and (Test-EditorPadding $Platform $Field.Current.ClassName $value $raw $children)) { return }
        throw 'occupied'
    }
    if ($Platform -eq 'bilibili') {
        if ($Field.Current.IsOffscreen) { throw 'editor' }
        if ($value.Length) { throw 'occupied' }
        if (!$Title) {
            if ($raw.Length -gt 18) { throw 'occupied' }
            $children = $Field.FindAll($Tree,[System.Windows.Automation.Condition]::TrueCondition)
            if (Test-EditorPadding $Platform $Field.Current.ClassName $value $raw $children) { return }
            if ($raw.Length -or $children.Count) { throw 'occupied' }
            return
        }
    }
    if (!$Title -and $Platform -eq 'reddit' -and $raw.Length -le 18) {
        $children = $Field.FindAll($Tree,[System.Windows.Automation.Condition]::TrueCondition)
        if (Test-EditorPadding $Platform $Field.Current.ClassName $value $raw $children) { return }
    }
    $text = $raw.Trim([char[]]"`r`n")
    $vp = $null
    if (!$value -and $text.Equals([string][char]0xfffc)) {
        # 无子节点的空框也可能返回对象占位符。包含子节点时保留原稿。
        if ($Field.FindFirst([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)) {
            throw 'occupied'
        }
        $text = ''
    } elseif (!$value -and $Field.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$vp)) {
        # Edge 可在空输入框上把可访问名称或对象占位符当作可读文字。
        if ($text -ceq $Field.Current.Name) { $text = '' }
    }
    if ($value -and ($Title -or $value.Trim() -cnotin @($hints))) { throw 'occupied' }
    if ($text -and $text -cnotin @($hints)) { throw 'occupied' }
    if (@(Find-Controls $Field Hyperlink).Count -or @(Find-Controls $Field Image).Count) { throw 'occupied' }
}

function Test-Title($Field, $Expected) {
    if (!$Field) { return !$Expected }
    if (!$Expected) { return !(Read-Value $Field) }
    $value = Read-Value $Field
    if ($Field.Current.ClassName -cmatch '^ProseMirror hb-editor(?: ProseMirror-focused)?\z') {
        return ([string](Read-Text $Field)).Equals($Expected) -and (!$value -or $value.Equals($Expected))
    }
    if (!$value) { $value = (Read-Text $Field).Trim([char[]]"`r`n") }
    return $value -ceq $Expected
}

. (Join-Path $PSScriptRoot 'x-readback.ps1')
. (Join-Path $PSScriptRoot 'discord-readback.ps1')
. (Join-Path $PSScriptRoot 'bilibili.ps1')
. (Join-Path $PSScriptRoot 'heybox.ps1')

function Test-Body($Field, $Job) {
    if ($Job.tables -and @(Find-Controls $Field Table).Count -ne $Job.tables) { return $false }
    if ($Job.links.Count) {
        $links = @(Find-Controls $Field Hyperlink)
        if ($links.Count -ne $Job.links.Count) { return $false }
        for ($i=0; $i -lt $links.Count; $i++) {
            if ((Read-Value $links[$i]) -cne $Job.links[$i]) { return $false }
        }
    }
    if ($Job.platform -eq 'x') { return (Get-XReadback $Field $Job.plain) -eq 'filled' }
    if ($Job.platform -eq 'bilibili') { return Test-BilibiliDynamic $Field $Job.plain }
    if ($Job.platform -eq 'bilibili-article' -or ($Job.platform -eq 'reddit' -and $Job.html)) {
        $wanted = if ($Job.html) { $Job.articleText } else { $Job.plain }
        if (!$wanted) { return $false }
        $text = [string](Read-Text $Field) -replace '\r\n?', "`n"
        $value = [string](Read-Value $Field) -replace '\r\n?', "`n"
        return $text.Equals($wanted) -and $value.Equals($wanted)
    }
    if ($Job.platform -eq 'heybox') { return Test-HeyboxBody $Field $Job.plain }
    if ($Job.platform -eq 'discord') { return Test-DiscordBody $Field $Job.plain }
    $text = Read-Text $Field
    if ($Job.html) {
        # 按可见文本节点比较，避开自动列表编号和编辑器自带的付费墙控件。
        $parts = $Field.FindAll($Tree,[System.Windows.Automation.Condition]::TrueCondition)
        $actual = [System.Text.StringBuilder]::new()
        foreach ($node in $parts) {
            if ($node.Current.ControlType -in @([System.Windows.Automation.ControlType]::Text,[System.Windows.Automation.ControlType]::Hyperlink)) {
                [void]$actual.Append($node.Current.Name)
            }
        }
        $expected = $Job.blocks -join ''
        $lines = @($text -split '\r?\n' | Where-Object { $_.Length })
        if ($Job.platform -eq 'patreon' -and $lines.Count -gt 2 -and $lines[0].Equals([string][char]0xfffc) -and
            $lines[1] -in @('付费访问从这里开始','Paid access starts here')) { $lines = $lines[2..($lines.Count - 1)] }
        if (($lines -join "`n").Equals(($Job.blocks -join "`n"))) { return $true }
        if ($Job.convertedTable) { return $false }
        return ($actual.ToString() -replace '[\r\n]', '').Equals($expected) -or ($lines -join '').Equals($expected)
    }
    $actual = ($text -replace '\r\n?', "`n").TrimEnd([char[]]"`n")
    return $actual -ceq $Job.plain.TrimEnd([char[]]"`n") -or (Read-Value $Field) -ceq $Job.plain
}
