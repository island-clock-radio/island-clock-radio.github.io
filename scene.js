const canvas=document.getElementById('scene'), ctx=canvas.getContext('2d')
function paint(h,w){
 const dark=h<6||h>=19, snow=w==='Snowy', rain=w==='Rainy'
 let seed=571
 const rnd=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296)
 const rect=(x,y,a,b,c)=>{ctx.fillStyle=c;ctx.fillRect(Math.round(x),Math.round(y),a,b)}
 const poly=(pts,c)=>{ctx.fillStyle=c;ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill()}
 const sky=ctx.createLinearGradient(0,0,0,135);sky.addColorStop(0,dark?'#39476a':rain?'#94b3bd':snow?'#adcbd7':'#99d9db');sky.addColorStop(1,dark?'#bd9fa1':'#ffe8b9');rect(0,0,660,193,sky)
 const orb=(x,y,r,c)=>{ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill()}
 orb(357,47,17,dark?'#ffedbb':'#ffedaa')
 for(let i=0;i<16;i++){const x=rnd()*660,y=12+rnd()*78;rect(x,y,22+rnd()*28,3,'#fff9e788');rect(x+8,y-3,13,3,'#fff9e788')}
 poly([[0,120],[70,96],[109,105],[162,86],[280,124],[388,97],[437,105],[510,76],[604,111],[660,92],[660,142],[0,142]],dark?'#748594':'#98b9a7')
 rect(0,120,660,73,dark?'#587d8a':'#73bcbc')
 for(let i=0;i<105;i++)rect(rnd()*660,121+rnd()*74,3+rnd()*29,1,'#e5f7de88')
 poly([[345,168],[377,163],[408,149],[454,146],[484,132],[542,126],[598,127],[660,113],[660,193],[430,193]],'#e7c79a')
 poly([[351,166],[406,148],[458,143],[489,127],[544,121],[598,123],[660,107],[660,151],[572,146],[518,151],[470,164],[409,172]],snow?'#eef0dd':'#85a975')
 for(let i=0;i<18;i++){let x=530+rnd()*145,y=110+rnd()*26,s=8+rnd()*15;rect(x-1,y,3,9,'#74694e');poly([[x,y-s*1.8],[x-s*.55,y-s*.55],[x-s*.3,y-s*.55],[x-s*.72,y+2],[x+s*.7,y+2],[x+s*.3,y-s*.55],[x+s*.56,y-s*.55]],snow?'#deece2':dark?'#486d65':'#608b70')}
 poly([[471,143],[478,80],[493,80],[500,143]],'#f5eed6');poly([[474,116],[476,99],[496,99],[497,116]],'#cb795d');rect(475,75,21,6,'#4c6565');rect(478,64,15,11,'#ffdfa1');rect(478,64,2,11,'#486163');rect(490,64,2,11,'#486163');poly([[473,65],[485,55],[498,65]],'#b56653');rect(482,129,6,14,'#617773');rect(484,87,4,6,'#678083')
 if(rain||snow)for(let i=0;i<120;i++){let x=rnd()*660,y=rnd()*193;if(snow)rect(x,y,2,2,'#fffdf1');else poly([[x,y],[x+1,y],[x-2,y+6],[x-3,y+6]],'#d7ececa8')}
}
