const paragraphs = [
  'The crew checked the route just before sunrise. A thin layer of mist covered the water, and the eastern trail looked ready for the morning walk.',
  'Field notes described the path from the bridge to the old shelter. The notes recorded fallen branches, soft ground, and the position of the nearest gate.',
  'A guide walked with the visitors and explained how the tide shaped the shoreline. Everyone stopped by the stone steps to look toward the sand banks.',
  'The afternoon report described the condition of the signs. It recorded which ones needed cleaning and which ones should be moved nearer to the path.',
];

const section = Array.from({ length: 15 }, (_, index) => paragraphs[index % paragraphs.length]).join('\r\n\r\n');
const labels = ['Route\u00a0summary','Water\u00a0summary','Shelter\u00a0summary'];
export const longPlain = ['Route\u00a0summary begins here.', section, 'Water\u00a0summary follows.',section, 'Shelter\u00a0summary ends the report.',
  'The route map has one unreviewed trail\u00a0marker.', 'Citation: field\u00a0journal.', 'There is a marker here.\u200b'].join('\r\n\r\n');
export const longTargets = Object.freeze(labels.map(label => longPlain.indexOf(label) + label.indexOf('\u00a0')));
export const longPlainExpected = labels.reduce((text, label) => text.replace(label,label.replace('\u00a0',' ')),longPlain);

const filler = paragraphs.join(' ').repeat(8);
export const longRich = Object.freeze({
  plain: 'Review early\u00a0notes ' + filler + ' and later\u00a0records with field journal.',
  html: '<p><strong>Review early\u00a0notes</strong> ' + filler + ' and <em>later\u00a0records</em> with <cite>field <a href="https://example.invalid/journal">journal</a></cite>.</p>',
});
