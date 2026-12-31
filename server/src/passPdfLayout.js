// Measure wrapped text before placing the next pass element.
export function drawPassText(
  doc,
  value,
  { x, y, width, fontSize, minFontSize = 10, maxHeight, color = '#171717', characterSpacing = 0 },
) {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
  let size = fontSize;
  const options = { width, align: 'center', lineGap: 1, characterSpacing };
  doc.fontSize(size);
  while (text && doc.heightOfString(text, options) > maxHeight && size > minFontSize) {
    size = Math.max(minFontSize, size - 0.5);
    doc.fontSize(size);
  }
  const height = text ? Math.min(maxHeight, doc.heightOfString(text, options)) : 0;
  if (text) doc.fillColor(color).text(text, x, y, { ...options, height: maxHeight, ellipsis: true });
  return { bottom: y + height, height, fontSize: size };
}
