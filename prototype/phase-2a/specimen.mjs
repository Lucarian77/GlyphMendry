export const specimens = Object.freeze({
  plain: 'GlyphMendry sample\nA bold word and a café.\n• First item\n• Second item\nName\tValue\nAlpha\t42',
  html: [
    '<h2 style="font-family: Georgia, serif; font-size: 22px;">GlyphMendry sample</h2>',
    '<p style="font-family: Georgia, serif; font-size: 15px;">A <strong>bold</strong> word and a café.</p>',
    '<ul><li>First item</li><li>Second item</li></ul>',
    '<table><thead><tr><th scope="col">Name</th><th scope="col">Value</th></tr></thead>',
    '<tbody><tr><td>Alpha</td><td>42</td></tr></tbody></table>',
  ].join('\n'),
});
