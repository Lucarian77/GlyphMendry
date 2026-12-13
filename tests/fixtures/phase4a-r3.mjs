export const unchangedProtected = {
  plain: 'Heading\r\nCitation a\u00a0b.',
  html: '<h2>Heading</h2><p><cite><a href="https://fixture.invalid/source" data-citation="synthetic">Citation a\u00a0b.</a></cite></p>',
};

export const mixedFormatting = {
  plain: 'Formatting\r\nRead a\u00a0b, c\u00a0d and reference.',
  html: '<h2>Formatting</h2><p style="font-family:Georgia ; color :blue; background-color : yellow;"><strong>Read <em>a\u00a0b</em></strong>, <u>c\u00a0d</u> <s>and</s> <cite><a href="https://fixture.invalid/source">reference</a></cite>.</p>',
  canonical: '<h2>Formatting</h2><p style="font-family: Georgia; color: blue; background-color: yellow"><strong>Read <em>a\u00a0b</em></strong>, <u>c\u00a0d</u> <s>and</s> <cite><a href="https://fixture.invalid/source">reference</a></cite>.</p>',
};

export const nestedList = {
  plain: 'Heading\r\nParent a\u00a0b\r\nRepeat c\u00a0d\r\nRepeat c\u00a0d\r\n• literal source a\u00a0b\r\nAfter.',
  html: '<h2>Heading</h2><ul><li>Parent <strong>a\u00a0b</strong><ol start="-999"><li>Repeat c\u00a0d</li><li value="999">Repeat c\u00a0d</li></ol></li><li>• literal <cite>source a\u00a0b</cite></li></ul><p>After.</p>',
  resultPlain: 'Heading\r\nParent a b\r\nRepeat c d\r\nRepeat c d\r\n• literal source a\u00a0b\r\nAfter.',
  resultHtml: '<h2>Heading</h2><ul><li>Parent <strong>a b</strong><ol start="-999"><li>Repeat c d</li><li value="999">Repeat c d</li></ol></li><li>• literal <cite>source a\u00a0b</cite></li></ul><p>After.</p>',
};
