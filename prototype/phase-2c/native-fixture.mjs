const fixtures = [
  { plain: 'Read a\u00a0b and c\u00a0d.', html: '<p style="font-family: Georgia; font-size: 18px">Read <strong>a\u00a0b</strong> and <em>c\u00a0d</em>.</p>' },
  { plain: 'Heading\r\nReview c\u00a0d and source.', html: '<h2 style="color: blue">Heading</h2><p>Review <b style="background-color: yellow">c\u00a0d</b> and <a href="https://fixture.invalid/source" data-citation="synthetic">source</a>.</p>' },
];
const status = document.getElementById('fixture-status');
for (const [index, id] of ['fixture-one', 'fixture-two'].entries()) {
  document.getElementById(id).addEventListener('click', async event => {
    if (!event.isTrusted) return;
    status.textContent = 'Copying synthetic fixture…';
    try {
      const { plain, html } = fixtures[index];
      await navigator.clipboard.write([new ClipboardItem({
        'text/plain': new Blob([plain], { type: 'text/plain' }),
        'text/html': new Blob([html], { type: 'text/html' }),
      })]);
      status.textContent = 'Synthetic fixture copied.';
    } catch {
      status.textContent = 'Synthetic fixture copy failed.';
    }
  });
}

document.getElementById('destination').addEventListener('paste', event => {
  event.preventDefault();
  const types = Array.from(event.clipboardData?.types ?? []);
  document.getElementById('destination-status').textContent =
    `${event.isTrusted ? 'Native paste' : 'Synthetic paste'}. Formats ${types.join(', ')}.`;
});
