const { teaTypeBySlug } = require('../utils/teaTypes');

test('The tea type dictionary includes Rooibos with the site label', () => {
  expect(teaTypeBySlug('rooibos')).toEqual({
    slug: 'rooibos',
    label: 'Ройбуш (路易波士茶 - Lùyì bōshì chá)',
    ru: 'Ройбуш',
    en: 'Rooibos',
    zh: '路易波士茶',
  });
});
