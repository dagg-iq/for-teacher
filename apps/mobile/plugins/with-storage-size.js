// يرفع حدّ قاعدة AsyncStorage على أندرويد (الافتراضي ٦ ميغابايت فقط — يمتلئ خلال سنة دراسية بالحضور والدرجات).
// المكتبة تقرأ الخاصية AsyncStorage_db_size_in_MB من gradle.properties.
const { withGradleProperties } = require('expo/config-plugins');

module.exports = function withStorageSize(config, sizeMb = 512) {
  return withGradleProperties(config, (c) => {
    c.modResults = c.modResults.filter((p) => !(p.type === 'property' && p.key === 'AsyncStorage_db_size_in_MB'));
    c.modResults.push({ type: 'property', key: 'AsyncStorage_db_size_in_MB', value: String(sizeMb) });
    return c;
  });
};
