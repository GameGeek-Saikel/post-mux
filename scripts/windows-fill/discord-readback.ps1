# 从原稿推导 Slate 的两种读数，不从实际文字中删除空白或对象。
function Test-DiscordBody($Field, [string]$Expected) {
    $text = [string](Read-Text $Field) -replace '\r\n?', "`n"
    $value = [string](Read-Value $Field) -replace '\r\n?', "`n"
    $wanted = $Expected -replace '\r\n?', "`n"
    if (!$wanted.Length) { return $false }
    if ($text.Equals($wanted) -and $value.Equals($wanted)) { return $true }

    $bom = [string][char]0xfeff
    $obj = [string][char]0xfffc
    $lines = $wanted.Split([char]10)
    $quotes = @(Find-Controls $Field Group)
    $images = @(Find-Controls $Field Image)
    $q = 0
    $img = 0
    for ($i = 0; $i -lt $lines.Length; $i++) {
        $line = $lines[$i]
        if (!$line.Length) { $lines[$i] = $bom; continue }
        if ($line.StartsWith('> ')) {
            if ($q -ge $quotes.Count -or $quotes[$q].Current.LocalizedControlType -notin @('引用标记','blockquote','引用區塊')) { return $false }
            $line = $line.Substring(2)
            $parts = @(Find-Controls $quotes[$q] Text | ForEach-Object { $_.Current.Name })
            if (!($parts -join '').Equals($line)) { return $false }
            $q++
        }
        # 只接受已核对的行首表情、图像名称和两侧的占位符。
        if ($line.StartsWith('🎮 ')) {
            if ($img -ge $images.Count -or $images[$img].Current.ClassName -cne 'emoji' -or
                !$images[$img].Current.Name.Equals(':video_game:')) { return $false }
            $line = "$bom`n$obj`n:video_game:`n$bom`n" + $line.Substring('🎮'.Length)
            $img++
        }
        $lines[$i] = $line
    }
    if ($q -ne $quotes.Count -or $img -ne $images.Count) { return $false }
    $rendered = $lines -join "`n"
    return $text.Equals($rendered) -and $value.Equals($rendered.Replace($obj, ''))
}
