/** تنسيق ورقة الامتحان (يُضاف لتنسيق الطباعة العام) */
export const EXAM_CSS = `
.exam{direction:ltr;text-align:left;font-family:'Times New Roman',Body,serif}
.exam-head .l{text-align:left;direction:ltr}
.exam-head .model{display:inline-block;margin-top:1.5mm;border:1px solid #111;padding:.3mm 3mm;font-weight:700;direction:ltr}
.student{display:flex;justify-content:space-between;gap:4mm;margin:1mm 0 2mm;font-size:.95em}
.student span{display:flex;gap:1.5mm;align-items:flex-end}
.student i{display:inline-block;min-width:45mm;border-bottom:1px dotted #444;height:1.1em}
.student i.s{min-width:14mm}
.instr{font-weight:700;border-bottom:1px solid #999;padding-bottom:1mm;margin-bottom:3mm}
.qh{font-size:1.12em;margin:4mm 0 1.5mm;display:flex;gap:2mm;align-items:baseline}
.qh .mk,.ph .mk{margin-left:auto;font-weight:700;white-space:nowrap}
.ph{margin:2.5mm 0 1.5mm;display:flex;gap:2mm;align-items:baseline;padding-left:3mm}
.only{font-style:italic;font-weight:400}
.it{margin:0 0 1.6mm;padding-left:7mm;line-height:1.7;position:relative}
.it .n{position:absolute;left:1mm;font-weight:700}
.row2{display:flex;direction:ltr;gap:4mm}
.row2 .it{flex:1;min-width:0}
.opts{display:flex;flex-wrap:wrap;gap:1mm 9mm;padding-left:2mm}
.gap{display:inline-block;min-width:26mm;border-bottom:1px solid #222;height:1em}
.gap.wide{min-width:70mm}
.tf .gap{min-width:14mm}
.dir{font-style:italic}
.atom.lines{margin:0 0 1.2mm 7mm}
.ln{border-bottom:1px dotted #777;height:7mm}
.atom.passage{border:1px solid #333;border-top:0;border-bottom:0;padding:0 3.5mm 1.5mm;margin:0 0 0 3mm;line-height:1.75;text-align:justify}
.atom.passage.pfirst{border-top:1px solid #333;padding-top:2.5mm;margin-top:1mm}
.atom.passage.plast{border-bottom:1px solid #333;padding-bottom:2.5mm;margin-bottom:2.5mm}
.passage p{margin:0;text-indent:6mm}
.passage .ptitle{text-align:center;font-weight:700;margin-bottom:1mm}
.box{display:flex;flex-wrap:wrap;justify-content:center;gap:2mm 6mm;border:1px solid #333;padding:2mm 3mm;margin:0 0 2mm 7mm}
.box span{font-weight:700}
table.match{border-collapse:collapse;margin:1mm 0 1mm}
table.match th{font-weight:700;text-align:left;padding:0 4mm 1mm 0}
table.match td{padding:.6mm 4mm .6mm 0;vertical-align:top}
table.match td.mgap .gap{min-width:12mm}
.dialogue div{margin-bottom:.8mm}
.guide{font-style:italic;color:#333}
.miss{letter-spacing:.6mm;font-weight:700}
.free p{margin:0 0 1.5mm}
.end{text-align:center;font-weight:700;font-style:italic;margin-top:6mm;font-size:1.1em}
.keyg{margin:0 0 2.5mm}
.keyg ol{margin:.5mm 0 0;padding-left:8mm;columns:2;column-gap:8mm}
.keyg li{break-inside:avoid}
table.sheet{border-collapse:collapse;margin:1mm 0 3mm}
table.sheet td{padding:1mm 2.5mm;text-align:center}
table.sheet td:first-child{font-weight:700;text-align:right;padding-right:4mm}
.bub{display:inline-block;width:6mm;height:6mm;line-height:6mm;border:1px solid #222;border-radius:50%;font-size:.85em}
.shorthead{display:flex;gap:2mm;align-items:baseline;border-bottom:1.5px solid #111;padding-bottom:1.5mm;margin-bottom:3mm}
.shorthead .mk{margin-left:auto;font-weight:700}
.sheetg{break-inside:avoid}
`;
