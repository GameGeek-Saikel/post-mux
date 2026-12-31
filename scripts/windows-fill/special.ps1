# 原生选项只能从已绑定编辑器内的已知控件选择。匹配冲突时保留草稿。
function Find-Special($Doc, $Kind, $Class, $Name = '') {
    $nodes = @(Find-Controls $Doc $Kind | Where-Object {
        $_.Current.ClassName -cmatch $Class -and (!$Name -or $_.Current.Name -ceq $Name)
    })
    if ($nodes.Count -ne 1) { throw 'special' }
    return $nodes[0]
}

function Invoke-SpecialControl($Session, $Control) {
    if ($Control.Current.IsOffscreen) {
        Assert-Context $Session
        $Control.GetCurrentPattern([System.Windows.Automation.ScrollItemPattern]::Pattern).ScrollIntoView()
        Start-Sleep -Milliseconds 350
    }
    $invoke = $Control.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
    Assert-Context $Session
    if ($Control.Current.IsOffscreen -or !$Control.Current.IsEnabled) { throw 'special' }
    $invoke.Invoke()
    Start-Sleep -Milliseconds 450
}

function Set-SpecialInput($Session, $Field, $Value) {
    Assert-Context $Session
    if ((Read-Value $Field) -or $Field.Current.IsPassword) { throw 'special' }
    $Field.SetFocus()
    Start-Sleep -Milliseconds 150
    Assert-Context $Session
    if (!$Field.Current.HasKeyboardFocus -or (Read-Value $Field)) { throw 'special' }
    $Field.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).SetValue($Value)
    Start-Sleep -Milliseconds 900
    Assert-Context $Session
    if ((Read-Value $Field) -cne $Value) { throw 'special' }
}

function Get-TagInput($Doc) {
    $tags = @(Find-Controls $Doc ComboBox | Where-Object {
        $_.Current.Name -cin @('添加标签','新增標籤','添加標籤','Add tags') -and $_.Current.ClassName -cmatch '_autoInput\b'
    })
    if ($tags.Count -ne 1) { throw 'special' }
    return $tags[0]
}

function Assert-SpecialEmpty($Session, $Job) {
    if (!$Job.special) { return }
    Assert-Context $Session
    $doc = $Session.Doc
    switch ($Job.platform) {
        'bilibili' {
            if (@(Find-Controls $doc Group | Where-Object { $_.Current.ClassName -match '^bili-topic-(item normal|selector__bulletin__clear)' }).Count) { throw 'occupied' }
            $null = Find-Special $doc Group '^bili-topic-search__input$'
        }
        'bilibili-article' { $null = Find-Special $doc Button '\btopic-button\b' '添加话题' }
        'heybox' {
            if (@(Find-Controls $doc Group | Where-Object { $_.Current.ClassName -match '^editor__(topic|hashtag)-item' }).Count) { throw 'occupied' }
        }
        'afdian' {
            if ($Job.special.plan) { $null = Get-AfdianParent $doc '选择方案' '^placeholder-box ' }
            if ($Job.special.album) { $null = Get-AfdianParent $doc '加入作品集' '^item-box pointer ' }
            if ($Job.special.preview) { $null = Get-AfdianPreview $doc }
        }
        'patreon' {
            $tag = Get-TagInput $doc
            if ((Read-Value $tag) -or @(Find-Controls $doc Button | Where-Object {
                $_.Current.Name -match '^(删除|移除).*(标签|標籤)$|^(Remove|Delete).*tag'
            }).Count) { throw 'occupied' }
        }
    }
}

function Add-PatreonTags($Session, $Tags) {
    foreach ($name in $Tags) {
        $field = Get-TagInput $Session.Doc
        Set-SpecialInput $Session $field $name
        $hint = Find-Special $Session.Doc Text '.*' 'Enter ↩'
        $again = Get-TagInput $Session.Doc
        Assert-Context $Session
        if (!$field.Current.HasKeyboardFocus -or $field.Current.IsOffscreen -or
            ![System.Windows.Automation.Automation]::Compare($field,$again) -or
            ![System.Windows.Automation.Automation]::Compare($field,$AE::FocusedElement) -or
            (Read-Value $field) -cne $name -or $hint.Current.IsOffscreen -or
            [System.Windows.Forms.Control]::ModifierKeys -ne [System.Windows.Forms.Keys]::None) { throw 'special' }
        # 只在 Patreon 的添加标签组合框内确认当前值，不向正文控件发送按键。
        Assert-Context $Session
        [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
        Start-Sleep -Milliseconds 600
        Assert-Context $Session
        if (Read-Value (Get-TagInput $Session.Doc)) { throw 'special' }
        $chip = Find-Special $Session.Doc Text '.*' $name
        $remove = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetNextSibling($chip)
        if (!$remove -or $remove.Current.ControlType -ne [System.Windows.Automation.ControlType]::Button -or
            $remove.Current.Name -notmatch '删除|移除|Remove|Delete' -or !$remove.Current.Name.Contains($name)) { throw 'special' }
    }
}

function Add-ExactTopic($Session, $Kind, $Name) {
    $doc = $Session.Doc
    switch ($Kind) {
        'dynamic' {
            Invoke-SpecialControl $Session (Find-Special $doc Group '^bili-topic-search__input$')
            $field = Find-Special $doc Edit '^bili-topic-search__input__inner$' '搜索话题'
            $resultClass = 'bili-topic-item cloud'
            $selectedClass = 'bili-topic-item normal'
        }
        'community' {
            Invoke-SpecialControl $Session (Find-Special $doc Button '^editor__add-btn$' '添加社区')
            $field = Find-Special $doc Edit '^editor__search-input--input$' '搜索社区'
            $resultClass = 'editor-model__topic-list-item'
            $selectedClass = 'editor__topic-item'
        }
        'hashtag' {
            Invoke-SpecialControl $Session (Find-Special $doc Button '^editor__add-btn$' '添加话题')
            $field = Find-Special $doc Edit '^editor__search-input--input$' '搜索话题'
            $resultClass = 'editor-model__hashtag-list-item'
            $selectedClass = 'editor__hashtag-item'
        }
        default { throw 'special' }
    }
    Set-SpecialInput $Session $field $Name
    $matchesFound = @(Find-Controls $doc Group | Where-Object {
        $_.Current.ClassName -ceq $resultClass -and @(Find-Controls $_ Text)[0].Current.Name -ceq $Name
    })
    if ($matchesFound.Count -ne 1) { throw 'special' }
    Invoke-SpecialControl $Session $matchesFound[0]
    $chosen = @(Find-Controls $doc Group | Where-Object {
        $_.Current.ClassName -ceq $selectedClass -and @(Find-Controls $_ Text)[0].Current.Name -ceq $Name
    })
    if ($chosen.Count -ne 1) { throw 'special' }
}

function Add-ArticleTopic($Session, $Name) {
    $doc = $Session.Doc
    Invoke-SpecialControl $Session (Find-Special $doc Button '\btopic-button\b' '添加话题')
    $field = Find-Special $doc Edit '\btopic-search-input$' '搜索话题'
    Set-SpecialInput $Session $field $Name
    $dialog = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($field)
    if ($dialog.Current.ClassName -cne 'vui_dialog--wrapper') { throw 'special' }
    $pattern = '^' + [regex]::Escape($Name) + ' [0-9.万亿]+浏览 [0-9.万亿]+讨论$'
    $radio = @(Find-Controls $dialog RadioButton | Where-Object {
        $_.Current.ClassName -ceq 'vui_radio--input-original' -and $_.Current.Name -cmatch $pattern
    })
    if ($radio.Count -ne 1) { throw 'special' }
    $choice = $radio[0].GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern)
    Assert-Context $Session
    $choice.Select()
    Start-Sleep -Milliseconds 350
    if (!$choice.Current.IsSelected -or $radio[0].Current.Name -cnotmatch $pattern) { throw 'special' }
    Invoke-SpecialControl $Session (Find-Special $dialog Button '^vui_button vui_button--blue$' '确认')
    $null = Find-Special $doc Text '.*' $Name
    if (@(Find-Controls $doc Button | Where-Object { $_.Current.ClassName -match '\btopic-button\b' -and $_.Current.Name -eq '添加话题' }).Count) { throw 'special' }
}

function Get-HeyboxSetting($Doc, $Label) {
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
    $controls = @(Find-Controls $Doc Group | Where-Object {
        $_.Current.ClassName -cmatch '^selector__box( |$)' -and $walker.GetPreviousSibling($_).Current.Name -ceq $Label
    })
    if ($controls.Count -ne 1) { throw 'special' }
    return $controls[0]
}

function Set-HeyboxOptions($Session, $Options) {
    $labels = [ordered]@{ visibility='权限设置'; authorship='内容声明'; repost='转载权限'; notice='其他声明' }
    foreach ($key in $labels.Keys) {
        $value = $Options.$key
        if (!$value) { continue }
        $box = Get-HeyboxSetting $Session.Doc $labels[$key]
        $existing = @((Find-Controls $box Text) | ForEach-Object { $_.Current.Name })
        if ($existing.Count -eq 1 -and $existing[0] -ceq $value) { continue }
        if ($key -eq 'notice' -and $existing.Count) { throw 'special' }
        Invoke-SpecialControl $Session $box
        $option = @(Find-Controls $Session.Doc Group | Where-Object {
            $_.Current.ClassName -ceq 'selector__pull-list-item' -and @(Find-Controls $_ Text)[0].Current.Name -ceq $value
        })
        if ($option.Count -ne 1) { throw 'special' }
        Invoke-SpecialControl $Session $option[0]
        $box = Get-HeyboxSetting $Session.Doc $labels[$key]
        $null = Find-Special $box Text '.*' $value
    }
    foreach ($key in $labels.Keys) {
        if ($Options.$key) { $null = Find-Special (Get-HeyboxSetting $Session.Doc $labels[$key]) Text '.*' $Options.$key }
    }
}

function Get-AfdianParent($Doc, $Name, $Class) {
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
    $parents = @(Find-Controls $Doc Text | Where-Object { $_.Current.Name -ceq $Name } |
        ForEach-Object { $walker.GetParent($_) } | Where-Object { $_.Current.ClassName -cmatch $Class })
    if ($parents.Count -ne 1) { throw 'special' }
    return $parents[0]
}

function Get-AfdianPreview($Doc) {
    $label = Find-Special $Doc Text '^$' '文字预览'
    $checks = @(Find-Controls $Doc CheckBox)
    if ($checks.Count -ne 1 -or $checks[0].Current.Name) { throw 'special' }
    $a = $label.Current.BoundingRectangle
    $b = $checks[0].Current.BoundingRectangle
    if ($a.IsEmpty -or $b.IsEmpty -or $a.Right -gt $b.Left -or $a.Bottom -le $b.Top -or $a.Top -ge $b.Bottom) { throw 'special' }
    return $checks[0].GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
}

function Set-AfdianOptions($Session, $Options) {
    $doc = $Session.Doc
    if ($Options.plan) {
        Invoke-SpecialControl $Session (Get-AfdianParent $doc '选择方案' '^placeholder-box ')
        $item = '^item fs14 inline-flex-box flex-a-center flex-bet$'
        $null = Get-AfdianParent $doc '所有赞助者' $item
        Invoke-SpecialControl $Session (Get-AfdianParent $doc $Options.plan $item)
        Assert-AfdianPlan $doc $Options.plan
    }
    if ($Options.album) {
        Invoke-SpecialControl $Session (Get-AfdianParent $doc '加入作品集' '^item-box pointer ')
        $dialog = Find-Special $doc Group '^v--modal-box v--modal-album-pick v--modal$'
        $null = Find-Special $dialog Text '^$' '选择作品集'
        $pattern = '^' + [regex]::Escape($Options.album) + ' \d{4}-\d{2}-\d{2}$'
        $matchesByName = @(Find-Controls $dialog CheckBox | Where-Object { $_.Current.Name -cmatch $pattern })
        if ($matchesByName.Count -ne 1) { throw 'special' }
        $toggle = $matchesByName[0].GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern)
        if ($toggle.Current.ToggleState -ne 'Off') { throw 'special' }
        Assert-Context $Session
        $toggle.Toggle()
        Start-Sleep -Milliseconds 350
        if ($toggle.Current.ToggleState -ne 'On') { throw 'special' }
        Invoke-SpecialControl $Session (Get-AfdianParent $dialog '确定' '^vm-btn look3 w100 p10 pb10$')
        if (@(Find-Controls $doc Group | Where-Object { $_.Current.ClassName -match 'v--modal-album-pick' }).Count) { throw 'special' }
        $null = Find-Special $doc Text '^$' $Options.album
    }
    if ($Options.preview) {
        $desired = if ($Options.preview -ceq '开启') { 'On' } else { 'Off' }
        $switch = Get-AfdianPreview $doc
        if ($switch.Current.ToggleState -notin @('On','Off')) { throw 'special' }
        if ($switch.Current.ToggleState -ne $desired) {
            Assert-Context $Session
            $switch.Toggle()
            Start-Sleep -Milliseconds 450
        }
        if ((Get-AfdianPreview $doc).Current.ToggleState -ne $desired) { throw 'special' }
    }
    if ($Options.plan) { Assert-AfdianPlan $doc $Options.plan }
}

function Assert-AfdianPlan($Doc, $Plan) {
    if (@(Find-Controls $Doc Text | Where-Object { $_.Current.Name -ceq '选择方案' }).Count) { throw 'special' }
    $null = Get-AfdianParent $Doc $Plan '^placeholder-box '
}

function Invoke-SpecialFields($Session, $Job) {
    if (!$Job.special) { return }
    Assert-Context $Session
    switch ($Job.platform) {
        'afdian' { Set-AfdianOptions $Session $Job.special }
        'patreon' { Add-PatreonTags $Session $Job.special.tags }
        'bilibili' { Add-ExactTopic $Session 'dynamic' $Job.special.topics[0] }
        'bilibili-article' { Add-ArticleTopic $Session $Job.special.topics[0] }
        'heybox' {
            foreach ($community in $Job.special.communities) { Add-ExactTopic $Session 'community' $community }
            foreach ($topic in $Job.special.topics) { Add-ExactTopic $Session 'hashtag' $topic }
            Set-HeyboxOptions $Session $Job.special
        }
        default { throw 'special' }
    }
    Assert-Context $Session
}
