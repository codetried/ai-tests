// Tiny travel posters drawn in a 160 × 128 view box.
const ink = '#18203e', cream = '#fff2cc', snow = '#fffaf0', red = '#ff4c42', gold = '#ffbf40';
const path = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const line = (d, stroke = ink, width = 3) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot = (x,y,r,fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const box = (x,y,w,h,fill,r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
const rotate = (degrees,content) => `<g transform="rotate(${degrees} 80 64)">${content}</g>`;
const repeat = (n, draw) => Array.from({length:n}, (_,i) => draw(i)).join('');
const radial = (n,shape) => repeat(n,i => rotate(360*i/n,shape));
const star = (x,y,s) => path(`M${x} ${y-s}l${s/4} ${s*.75} ${s*.75} ${s/4} -${s*.75} ${s/4} -${s/4} ${s*.75} -${s/4} -${s*.75} -${s*.75} -${s/4} ${s*.75} -${s/4}Z`, snow);
const stars = repeat(34,i => dot((29*i+7)%157,(i*i*13+1)%127,i%3*.4+.45,cream))
  + star(31,43,6)+star(134,23,5)+star(121,97,7)+star(54,16,3);
const birds = line('M20 53q6 -3 11 2q2 -7 9 -7M43 32q5 0 8 4q4 -5 9 -4M122 44q6 -5 11 -3q2 -5 8 -6',ink,2);
const cloud = (x,y) => path(`M${x} ${y}q2 -6 11 -6a12 12 0 0 1 23 -4q11 -2 14 10Z`,cream);
const clouds = cloud(-7,48)+cloud(123,63)+cloud(98,31);
const hills = path('M0 89L21 72L55 91L105 67L138 80L160 65V128H0Z','#9967ad')+
  path('M0 96L28 84L83 105L140 85L160 91V128H0Z','#554387')+path('M0 112L71 103L160 119V128H0Z',ink);
const sea = box(0,86,160,42,'#11769b')+path('M0 98Q20 91 40 98T80 98T120 98T160 98V128H0Z','#143d6e')+
  line('M7 91h19m4 0h8m74 1h22m-7 12h24M5 111h28m66 5h20m-72 -12h14','#7aeee0',2);
const pine = (x,y,h,c) => path(`M${x} ${y}l${-h*.28} ${h}h${h*.56}Z`,c);
const grove = repeat(20,i => pine(i*9,88+(i*17)%27,42,ink));
const eyes = dot(60,66,8,ink)+dot(100,66,8,ink)+dot(62,63,2,snow)+dot(102,63,2,snow);
const disc = (outer,inner) => dot(80,64,49,ink)+dot(80,64,44,outer)+dot(80,64,38,inner);
const posters = [
  ['Sunrise','#ff7265',dot(78,61,34,cream)+birds+hills+grove],
  ['Sailboat','#51cdf1',clouds+path('M76 17L76 85H28Z',snow)+path('M82 34V85H125Z',gold)+sea+path('M23 87H137L118 102H48Z',red)+box(27,89,101,4,cream)],
  ['Compass','#16b19a',disc(gold,cream)+radial(16,box(79,28,2,7,ink))+rotate(32,path('M80 29L91 64H69Z',red)+path('M69 64H91L80 99Z',ink))+dot(80,64,5,gold)],
  ['Cherries','#ffb9cf',line('M51 79Q90 50 95 19Q91 47 110 81',ink,5)+path('M94 21Q48 6 39 36Q74 47 94 21','#108565')+dot(52,85,25,'#d41845')+dot(108,83,27,red)+dot(44,76,6,cream)+dot(99,73,6,snow)],
  ['Tent','#1c3970',stars+dot(114,32,14,gold)+hills+path('M22 116L68 44H96L144 116Z','#e56136')+path('M22 116L68 44L110 116Z',gold)+path('M47 116L68 70L85 116Z',ink)],
  ['Daisy','#6366da',radial(12,box(70,10,20,58,cream,10))+dot(80,64,24,'#ed6837')+dot(80,64,19,gold)],
  ['Alpine dawn','#ff9664',dot(106,45,29,'#ffe28b')+clouds+
    path('M0 84L42 45L61 62L96 42L120 66L143 51L160 68V128H0Z','#ca5367')+
    path('M0 99L32 78L74 21L126 83L160 63V128H0Z','#317795')+
    path('M74 21L65 67L81 61L103 101L136 94Z','#243b69')+
    path('M43 63L74 21L105 58L84 47L83 57L70 45L56 61L57 53Z',snow)+
    path('M0 77L85 107L160 77V128H0Z','#12969c')+grove],
  ['Lift off','#18326b',stars+dot(139,67,13,'#fe9560')+dot(144,62,4,'#e3624a')+
    rotate(34,path('M68 85L80 139L92 85Z',red)+path('M73 87L80 122L87 87Z',gold)+
    path('M67 54Q46 66 49 98L72 80H88L111 98Q114 66 93 54Z',red)+
    box(68,78,24,12,'#8de1e0',3)+path('M66 81Q49 38 80 6Q111 38 94 81Z',snow)+
    path('M80 6Q111 38 94 81H80Z','#bad9e4')+path('M80 6Q91 17 95 32H65Q69 17 80 6',red)+
    dot(80,51,12,ink)+dot(80,51,8,'#48cef6')+dot(77,48,3,snow)+box(66,77,28,5,red))+
    repeat(6,i=>dot(i*14-5,119+i%2*9,17,cream))],
  ['Midnight cat','#ff805f',dot(80,65,56,gold)+star(22,65,7)+star(138,38,6)+
    path('M34 70L36 16L64 39Q80 35 96 39L124 16L126 70Q135 105 102 111L116 128H44L58 111Q25 105 34 70',ink)+
    path('M42 48L42 28L55 42M118 48V28L105 42','#ff9175')+
    dot(60,69,12,'#8df3c4')+dot(100,69,12,'#8df3c4')+eyes+path('M74 83H86L80 89Z','#ff968a')+
    line('M80 89q-5 8 -12 3M80 89q5 8 12 3M48 84L20 79M48 90L19 94M112 84L140 79M112 90L141 94',cream,2)],
  ['Lighthouse','#5adace',clouds+birds+sea+path('M0 128L45 96L91 86L126 102L160 109V128Z',ink)+
    path('M54 102L66 42H90L102 102Z',snow)+path('M62 61H94L97 76H59Z M54 102L56 91H100L102 102Z',red)+
    box(65,24,26,18,ink)+box(69,27,18,12,gold)+path('M59 24L78 11L97 24Z',red)+box(58,41,40,5,ink)+box(75,50,6,8,ink)+box(74,81,8,13,ink,3)],
  ['Ring world','#432a82',stars+dot(30,93,9,'#ffb56a')+dot(119,17,6,'#82edf1')+
    rotate(-23,line('M15 64A65 12 0 0 1 145 64','#ed81bb',7)+dot(80,64,42,'#ff9b56')+
    path('M42 46Q66 -1 118 46Q73 55 42 46',gold)+path('M39 54Q80 63 121 54L122 67H38Z','#ed604b')+
    path('M42 82Q80 89 118 82A42 42 0 0 1 42 82','#d43972')+
    line('M15 64A65 12 0 0 0 145 64',cream,8))+star(134,80,5)],
  ['Balloon','#58bafb',clouds+hills+line('M65 76L74 95H86L95 76',ink,2)+box(72,92,16,12,'#b54738',3)+
    path('M69 84C64 76 41 61 46 36C52 0 108 0 114 36C119 61 96 76 91 84Z','#de314d')+
    path('M73 84C25 -13 135 -13 87 84Z',cream)+path('M78 84C55 -13 105 -13 82 84Z',gold)+box(69,81,22,5,ink,2)],
  ['Cactus','#ffba74',dot(113,44,22,cream)+hills+line('M81 126V29M81 80Q43 80 43 62V48M81 99Q119 99 119 71V62','#00675b',19)+dot(83,19,8,red)],
  ['Vinyl','#ff6585',dot(80,64,53,ink)+radial(2,path('M80 64L43 32Q53 19 73 15Z','#384069'))+dot(80,64,21,'#fd7749')+dot(80,64,5,cream)],
  ['Snowman','#84cafb',grove+dot(80,96,39,snow)+dot(80,48,28,snow)+box(50,66,60,10,red,4)+dot(71,44,3,ink)+dot(89,44,3,ink)+path('M80 49L111 55L80 58','#ff7731')+box(48,22,64,6,ink)+box(61,1,38,24,ink)],
  ['Lightning','#6950bb',stars+path('M84 9L40 72H77L64 120L125 49H90L105 9Z',gold)],
  ['Cabin','#f8af93',hills+grove+box(48,63,64,52,'#b85536')+path('M34 68L80 22L126 68Z',ink)+box(58,76,18,17,gold)+box(87,78,15,37,ink)],
  ['Billiards','#108968',dot(80,64,51,ink)+dot(80,64,29,cream)+line('M80 64a9 9 0 1 0 -.1 0a10 10 0 1 0 .1 0',ink,5)],
  ['Ice cream','#ff91ba',path('M48 65H112L80 123Z','#b55e35')+path('M48 65H80V123Z',gold)+dot(61,56,22,cream)+dot(98,56,22,'#a8ffe1')+dot(80,33,23,'#f3386e')+dot(75,25,6,snow)],
  ['Rainbow','#70cbee',repeat(6,i=>dot(80,89,71-i*10,[red,'#ff9426',gold,'#13b879','#6c59cd','#70cbee'][i]))+box(0,89,160,39,'#70cbee')+cloud(0,96)+cloud(110,96)],
  ['Anchor','#0e718b',line('M80 34V109M53 51H107M34 72Q36 102 80 109Q124 102 126 72',cream,9)+dot(80,25,16,cream)+dot(80,25,8,'#0e718b')],
  ['Camera','#ffa447',box(22,36,116,69,ink,9)+box(22,50,116,39,'#d2dee0')+box(57,24,46,16,ink,6)+dot(80,68,31,ink)+dot(80,68,24,'#367ca7')+dot(80,68,16,ink)+dot(89,58,6,snow)+dot(125,43,4,red)],
  ['Ladybird','#96d960',dot(80,35,25,ink)+dot(80,73,44,red)+line('M80 34V116',ink,5)+repeat(6,i=>dot(59+42*(i%2),52+21*Math.floor(i/2),8,ink))],
  ['Moon','#272752',stars+dot(80,64,46,cream)+dot(100,46,41,'#272752')+star(101,39,12)],
  ['Tulip','#ffc46d',line('M80 70V128','#076854',6)+path('M80 124Q24 119 28 81Q69 80 80 124M80 114Q84 71 131 73Q121 108 80 114','#009e6b')+path('M43 19L65 38L80 12L95 38L117 19V53A37 33 0 1 1 43 53Z','#e92951')],
  ['Volcano','#ff8770',clouds+dot(80,24,13,'#793857')+path('M0 128L66 37H94L160 128Z',ink)+path('M66 37H94L122 76L93 59L88 86L70 59L44 77Z',red)+path('M67 37L80 5L93 37Z',gold)],
  ['Clock','#19b8b2',disc('#f47351',cream)+radial(12,box(79,29,2,6,ink))+line('M62 48L80 64L106 48',ink,5)+dot(80,64,5,red)],
  ['Watermelon','#28a692',path('M15 43A65 65 0 0 0 145 43Z',cream)+path('M23 43A57 56 0 0 0 137 43Z','#ff4256')+repeat(7,i=>dot(44+12*i,59+i%2*17,3,ink))],
  ['Fox','#7056ae',path('M28 16L80 42L132 16L122 83L80 116L38 83Z','#ff8939')+path('M38 83L48 62L80 100L112 62L122 83L80 116Z',cream)+eyes+dot(80,102,7,ink)],
  ['Paper plane','#6ccaf2',clouds+path('M14 54L145 17L89 110L68 78L48 103L46 67Z',snow)+path('M46 67L145 17L68 78L48 103Z','#527dae')],
  ['Sunflower','#24637c',radial(16,box(72,8,16,55,gold,9))+dot(80,64,29,'#87392e')+dot(80,64,22,ink)],
  ['Waves','#ff917a',dot(80,56,34,gold)+birds+sea+repeat(4,i=>dot(i*48,91,23,'#11769b'))],
  ['Robot','#5ebdb6',line('M80 35V14M26 61H134',ink,10)+dot(80,14,9,red)+box(34,28,92,80,cream,15)+box(43,45,74,37,ink,10)+dot(60,63,8,'#28efda')+dot(100,63,8,'#28efda')+line('M64 93H96',ink,4)],
  ['Crystal','#452479',stars+path('M80 8L117 43L105 97L80 120L43 88L48 39Z','#51f2dd')+path('M80 8L93 48L80 120L65 48Z','#268acc')+path('M93 48L117 43L105 97L80 120Z','#814fde')],
  ['Beach umbrella','#7bdffc',sea+line('M80 39V119',ink,5)+path('M18 61A62 48 0 0 1 142 61Z',red)+path('M51 61A29 48 0 0 1 109 61Z',cream)],
  ['Mushroom','#32796c',grove+box(63,49,34,66,cream,14)+path('M23 67A57 55 0 0 1 137 67Z',red)+dot(80,32,11,snow)+dot(48,51,7,cream)+dot(111,51,7,cream)],
  ['Planet Earth','#252151',stars+dot(80,64,48,'#38a7ef')+path('M36 44L56 23L80 16L93 32L74 45L66 64L49 61ZM69 69L100 61L114 79L92 104L79 95Z','#79e09b')],
  ['Pencil','#98e9db',rotate(37,box(64,22,32,75,gold)+box(80,23,16,74,'#ff823c')+box(64,9,32,14,red)+box(64,22,32,8,ink)+path('M64 97H96L80 122Z',cream)+path('M74 113H86L80 122Z',ink))],
  ['Campfire','#303254',stars+line('M40 95L120 115M40 115L120 95','#cd7142',10)+path('M80 103Q21 99 53 43L64 57L81 8Q163 94 80 103',red)+path('M80 103Q53 98 82 50Q112 97 80 103',gold)],
  ['Medal','#e75064',path('M25 0H63L98 72H62ZM135 0H97L62 72H98Z',ink)+dot(80,78,42,gold)+dot(80,78,33,'#f88325')+path('M80 49L89 68L110 70L94 84L99 105L80 94L61 105L66 84L50 70L71 68Z',cream)],
];

export function illustration(id) {
  const [name,sky,content] = posters[id];
  return `<svg role="img" aria-label="${name}" viewBox="0 0 160 128">
    ${box(0,0,160,128,sky)}${content}</svg>`;
}
