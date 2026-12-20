// Rectangles include a two pixel transparent gutter. The art isn't on a
// mathematically perfect grid, particularly the tails and the boxing bags.
export const storyFrames = {
  cat:[[109,14,328,473],[560,10,386,470],[1046,109,443,358],[69,521,361,487],[486,553,481,445],[1031,548,467,457],[90,12,349,473],[601,12,344,474],[1079,12,349,474],[92,524,346,467],[602,523,347,468],[1062,533,433,463]],
  owl:[[87,39,316,426],[590,40,326,425],[1063,116,399,336],[62,549,366,438],[540,559,411,429],[1029,632,491,361],[90,37,335,435],[602,37,328,435],[1113,37,328,435],[90,549,335,434],[589,549,322,435],[1049,557,438,424]],
  bear:[[87,13,330,473],[572,18,335,468],[1011,111,467,368],[66,528,368,482],[514,565,447,443],[1009,617,447,396],[101,7,315,476],[598,8,311,474],[1100,8,340,474],[94,522,318,475],[590,522,316,474],[1035,532,446,462]],
  dog:[[52,14,393,461],[535,14,420,468],[1035,125,484,338],[43,534,400,472],[492,552,475,449],[1027,541,467,470],[72,14,380,470],[571,15,382,469],[1084,14,382,470],[68,531,389,465],[559,531,390,465],[1019,536,490,457]],
  rabbit:[[85,12,325,461],[579,12,327,461],[1044,106,416,359],[76,519,350,484],[546,521,399,479],[1028,555,439,442],[100,11,306,479],[612,11,306,479],[1124,11,321,479],[103,523,306,479],[612,523,305,479],[1056,528,441,473]],
  tiger:[[58,7,372,474],[556,7,384,473],[1042,104,432,367],[53,519,381,491],[483,553,475,450],[1005,535,506,478],[67,14,360,472],[580,15,356,471],[1091,14,368,472],[67,527,362,470],[571,527,361,470],[1034,540,463,457]],
  mouse:[[73,13,354,468],[560,13,366,466],[1048,101,448,358],[48,519,372,482],[523,565,421,433],[1036,590,477,407],[72,16,369,464],[565,19,370,460],[1065,19,366,460],[65,532,373,461],[553,534,373,458],[1022,547,467,439]],
  octopus:[[62,27,391,460],[565,27,388,460],[1042,95,445,376],[51,536,419,464],[537,547,426,448],[1027,542,487,459],[66,26,393,467],[569,26,381,465],[1074,26,381,467],[62,534,399,468],[555,535,388,465],[1021,543,483,456]],
  panda:[[50,30,358,449],[549,29,361,450],[1044,120,425,347],[42,539,391,460],[523,571,423,428],[1003,609,486,385],[66,29,353,456],[574,29,350,456],[1086,29,373,456],[64,543,352,454],[574,543,352,454],[1040,559,450,420]],
  penguin:[[93,20,316,470],[593,24,318,466],[1043,107,419,340],[76,534,356,473],[509,552,441,446],[1009,607,490,393],[103,23,302,471],[615,23,300,471],[1127,23,324,471],[103,536,305,470],[615,536,304,470],[1061,553,422,432]],
  lion:[[50,13,377,468],[539,10,384,471],[1022,110,471,359],[43,523,378,486],[484,534,476,465],[1009,538,444,464],[63,11,376,480],[572,11,373,479],[1081,11,376,479],[66,525,374,477],[569,526,370,476],[1033,552,471,442]],
};

// Local landmarks in 145-unit square coordinates. Separate hinges for the
// neck, the raised paw, typing and the toy keep each species' proportions.
const landmarks = {
  cat:     [77,78, 110,64, 77,126, 112,122, 85,98, 102,82, .78],
  owl:     [74,75, 114,81, 74,124, 123,61, 81,96, 101,79, 1.22],
  bear:    [78,81, 113,77, 78,123, 108,124, 81,91, 101,79, 1.14],
  dog:     [78,82, 114,69, 76,123, 111,122, 85,96, 104,78, .87],
  rabbit:  [81,92, 111,78, 76,127, 108,123, 83,97, 101,82, .73],
  tiger:   [73,80, 110,71, 77,123, 111,122, 82,99, 102,80, .91],
  mouse:   [78,82, 111,74, 73,121, 104,119, 84,97, 101,79, 1.04],
  octopus: [76,91, 114,80, 69,117, 119,72, 79,102, 102,80, .92],
  panda:   [80,85, 116,70, 77,124, 108,126, 84,98, 101,78, 1.29],
  penguin: [72,82, 109,72, 73,121, 103,123, 77,95, 101,78, 1.07],
  lion:    [75,87, 111,73, 78,122, 101,121, 84,98, 102,80, 1.16],
};
// Shoulder, wrist and hip levels in the same rig space. Each grip, both
// forearms and the prop move together between the shoulder and hip joints.
const grips = {
  cat:[69,80,108,124],owl:[67,81,111,125],bear:[65,77,107,124],
  dog:[69,81,109,125],rabbit:[79,90,116,131],tiger:[70,84,112,127],
  mouse:[68,79,110,125],octopus:[69,84,114,130],panda:[70,83,111,125],
  penguin:[65,80,109,123],lion:[75,88,115,130],
};

// Eye centers and iris extents in a 230-unit portrait. Local colours are
// the eyelids (cream face, fur patch or mask) and the pupil's natural shade.
const eyes = {
  owl:     [[96,80,19,18],[150,65,16,18],'#ffe4bf','#43201a'],
  bear:    [[101,86,14,14],[150,72,13,14],'#c68058','#321b11'],
  dog:     [[104,81,15,15],[150,66,13,15],'#f6b960','#352017'],
  rabbit:  [[111,105,14,14],[157,93,12,14],'#fff4e9','#2b1a14'],
  tiger:   [[104,83,17,14],[153,72,14,14],'#ffa039','#331911'],
  mouse:   [[114,92,14,13],[156,80,11,13],'#cdb7b2','#30201b'],
  octopus: [[102,101,17,17],[154,83,16,18],'#ff8b9b','#431e2a'],
  panda:   [[112,85,13,13],[157,71,11,11],'#524548','#281c15'],
  penguin: [[100,88,15,15],[148,76,12,15],'#fff1e0','#1e2736'],
  lion:    [[103,86,15,13],[151,74,13,14],'#ffbb6c','#401d12'],
};
export const storyMoves = {
  curious: [0,3.8], happy:[1,2.9], sleep:[2,5.6], five:[3,2.45], work:[4,4.4], play:[5,3.8],
  game:[6,5.4], phone:[7,6.2], lift:[8,2.95], snack:[9,3.1], sip:[10,2.13], bag:[11,2.65],
  tap:[3,2.16], jam:[0,3], stretch:[1,2.4], wash:[3,2.2], watch:[0,3.8], think:[0,3.5],
};

export function storyAction(scene, action, cue, speaking) {
  // Keep the original rig for lip sync, training, species signatures and
  // specialist animations. The existing controllers own the clock.
  if (speaking) return null;
  if (scene==='sleep' || scene==='nap') return 'sleep';
  if (scene==='tap' || action==='tap') return 'tap';
  if (cue==='pet') return 'happy';
  if (action==='highfive') return 'five';
  if (['type','typing','search','edit','test'].includes(action)) return 'work';
  if (action==='bat' || action==='ball') return 'play';
  if (action==='thinking') return 'think';
  if (Object.hasOwn(storyMoves,action)) return action;
  if (action && action!=='none') return null;
  if (scene==='work') return 'work';
  if (['rest','sit','hello','greeting','idle','wait','turn','glance','look'].includes(scene)) return 'curious';
  return null;
}

export async function loadStoryPlayer(canvas, id, kiki, readSheet) {
  const sheets = readSheet
    ? await Promise.all(['poses','actions'].map(sheet => readSheet(id, sheet)))
    : document.getElementById('art-'+id).content.textContent.split(' ');
  const [base,actions]=await Promise.all(sheets.map(src=>{
    const img=new Image();
    img.src=src;
    return img.decode().then(()=>img);
  }));
  return createStoryPlayer(canvas,id,base,actions,Path2D,kiki);
}

export function createStoryPlayer(canvas, id, art, extras, Path, kiki) {
  const g=canvas.getContext('2d');
  const [nx,ny,px,py,tx,ty,bx,by,hx,hy,punchX,punchY,pace]=landmarks[id];
  const cat=id==='cat' ? kiki.create(canvas,art,Path) : null;
  const {sin,cos,PI}=Math;
  const smooth=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
  const lob=(t,a,b,c,d)=>smooth((t-a)/(b-a))*(1-smooth((t-c)/(d-c)));
  const tau=2*PI;
  function draw(name,seconds,{phase,gaze=[0,0],still=false,leaving=0}={}) {
    const [frame,duration]=storyMoves[name];
    const t=still?0:seconds, p=still?0:phase??((t/duration)%1);
    if(cat && frame<6 && !['tap','wash','jam','stretch','watch','think'].includes(name)){
      return cat(name,t,{still,leaving,gaze,comfort:name==='happy'});
    }
    const [x,y,w,h]=storyFrames[id][frame];
    const source=frame>=6?extras:art;
    const scale=136/Math.max(w,h);
    const left=72-w*scale/2, top=141-h*scale;
    const spots=[];
    g.save();
    g.setTransform(1,0,0,1,0,0);
    g.clearRect(0,0,canvas.width,canvas.height);
    g.scale(canvas.width/155,canvas.height/155);
    g.translate(5.5,4);
    g.lineCap='round';g.lineJoin='round';
    function spot(kind,x,y,rx,ry=rx) {
      const m=g.getTransform();
      spots.push({kind,x:(m.a*x+m.c*y+m.e)*560/canvas.width,y:(m.b*x+m.d*y+m.f)*560/canvas.height,
        rx:rx*560/155,ry:ry*560/155});
    }
    const image=()=>g.drawImage(source,x,y,w,h,left,top,w*scale,h*scale);
    function at(ax,ay,angle,dx,dy,paint){
      g.save();g.translate(ax+dx,ay+dy);g.rotate(angle);g.translate(-ax,-ay);paint();g.restore();
    }
    function clip(path,paint,inverse=false){
      g.save();
      const cut=new Path(inverse?'M-10 -10 H160 V160 H-10Z '+path:path);
      g.clip(cut,inverse?'evenodd':'nonzero');paint();g.restore();
    }
    function dot(x,y,r,color) {
      g.beginPath();g.arc(x,y,r,0,tau);g.fillStyle=color;g.fill();
    }
    function focus(){
      const spec=eyes[id];
      if(!spec || frame!==0)return;
      const blink=lob(t%(4.2*pace),1.31*pace,1.39*pace,1.49*pace,1.6*pace);
      const lookX=name==='watch'?cos(t*1.6):gaze[0];
      const lookY=name==='watch'?-1:name==='think'?-smooth(t*2):gaze[1];
      const amount=Math.min(1,Math.hypot(lookX,lookY)*2);
      if(!amount&&!blink)return;
      g.save();g.scale(155/230,155/230);g.translate(-5.5*230/155,-4*230/155-1.42);
      for(const [index,[cx,cy,rx,ry]] of spec.slice(0,2).entries()){
        g.save();g.translate(cx,cy);g.rotate(-.23);
        if(amount){
          g.globalAlpha=amount;
          g.beginPath();g.ellipse((index?-1:1)*rx*.21+lookX*2,lookY*2,rx*.74,ry*.83,0,0,tau);
          g.fillStyle=spec[3];g.fill();
          dot(lookX*2-.5,lookY*2-ry*.37,rx*.18,'#fffdf3');
          g.globalAlpha=1;
        }
        if(blink){
          const w=rx+2.6,h=ry+2;
          g.beginPath();g.ellipse(0,0,w,h,0,0,tau);g.clip();
          g.fillStyle=spec[2];
          const lid=-h+(h+3)*blink;
          g.beginPath();g.moveTo(-w,-h);g.lineTo(w,-h);g.lineTo(w,lid);
          g.quadraticCurveTo(0,lid-ry*.91,-w,lid);g.fill();
          g.beginPath();g.moveTo(w,h);g.lineTo(-w,h);g.lineTo(-w,h+(3-h)*blink);
          g.quadraticCurveTo(0,h+(3-h)*blink-ry*.99*blink,w,h+(3-h)*blink);g.fill();
          g.strokeStyle=id==='panda'?'#180f11':'#301e19';g.lineWidth=3.4;
          g.beginPath();g.moveTo(-rx,lid);g.quadraticCurveTo(0,lid-ry*.92,rx,lid);g.stroke();
        }
        g.restore();
      }
      g.restore();
    }
    // Leave the feet planted. Overlap the two pieces inside the neck so
    // exposed fur stays opaque even at the limits of the tilt.
    function lean(ax,ay,angle,dip,reach=0) {
      const seam=extra=>'M-6 -6 H151 V'+(ay-6+extra)+' Q'+ax+' '+(ay+7+extra)+' -6 '+(ay-6+extra)+'Z';
      const overlap=Math.max(1.4,1-dip+Math.abs(angle)*62);
      clip(seam(-overlap),image,true);
      at(ax,ay,angle,reach,dip,()=>{clip(seam(.7),image);focus();});
    }
    // Move the raised limb, with a tucked pivot inside the shoulder.
    function wave(){
      const reach=name==='tap'?lob(p,.12,.19,.23,.32)+lob(p,.36,.43,.47,.61):0;
      const a=name==='wash'?-.14*lob(p,.08,.28,.8,.99)*(.7+.3*cos(4*PI*p)):
        .092*(1-cos(tau*p*2.7))*.5*lob(p,0,.13,.8,1);
      // The wrist is beside the cheek, sometimes in front of an ear.
      // Move the shoulder with the cheek to preserve their shared outline.
      const tilt=name==='wash'?a*.48:a*.34;
      lean(nx,py+30,tilt,1.3*reach+.55*sin(t*5),.8*reach);
      spot('five',px+tilt*30,py,16);
      if(reach>0){
        g.strokeStyle='rgba(240,175,72,'+reach+')';g.lineWidth=1.3;
        for(const a of [-1.4,-.92,-.45]){
          g.beginPath();g.moveTo(px+cos(a)*15,py+sin(a)*15);
          g.lineTo(px+cos(a)*(15+reach*5),py+sin(a)*(15+reach*5));g.stroke();
        }
      }
    }
    function glimmer(cx,cy,f){
      if(f<=0)return;
      g.save();g.globalAlpha=Math.min(1,f);
      for(let j=0;j<3;j++){
        const a=-.48-j*.6;
        dot(cx+Math.cos(a)*(9+4*f),cy+Math.sin(a)*(9+4*f),.9,'#ffb747');
      }
      g.restore();
    }
    function notes(){
      for(let i=0;i<3;i++){
        const q=(p*2+i/3)%1;
        at(0,0,.18*sin(i+q*PI),i%2?124:13,83-q*44,()=>{
          g.globalAlpha=sin(q*PI);
          g.fillStyle=['#e97c60','#4caf9c','#e7a43c'][i];
          g.fill(new Path('M0 0 V-10 L6 -12 V-8 L1.6 -6 V0 C1.6 4 -5 5 -5 2 Q-5 -1 0 0Z'));
        });
      }
    }
    spot('happy',nx,ny-29,46,46);
    spot('five',74,119,35,18);
    spot('play',27,111,15,21);
    if(frame===5)spot('play',bx,by,21);
    if(still){
      image();
      if(frame===3)spot('five',px,py,16);
    } else if(frame===0 || frame===1){
      const pulse=sin(t*2.38/pace), content=frame===1?lob(p,0,.26,.68,1):0;
      const tilt=(id==='dog' || id==='penguin'?.052:.031)*sin(t*2.1/pace);
      const sway=name==='jam'?.082*sin(4*PI*p):0;
      const u=name==='watch'?sin(t*2)*.064:0;
      const rise=name==='stretch'?lob(p,.12,.44,.7,.96)*2:0;
      lean(nx,ny,tilt+sway+u-.043*content+.042*gaze[0],
        1+pulse*.85+content*.8+gaze[1]*.45-rise, .66*sin(t*2.7));
      if(name==='jam')notes();
      if(name==='watch')dot(78+53*cos(t*1.6),34+19*sin(t*3.2),1.85,'#efa634');
      if(name==='think')for(let j=0;j<3;j++)dot(115+j*8,24-j*6,1.3+.8*cos(t*5-j), '#dfa351');
    } else if(frame===2){
      lean(71,top+h*scale*.72,.008*sin(t*1.9/pace),-1.42*(1-cos(t*1.92/pace))*.5);
    } else if(frame===3){
      wave();
    } else if(frame===4){
      const tap=(sin(t*14.2)+1)*.5*(1-lob(t%2.9,1.3,1.6,2,2.45));
      lean(71,top+h*scale*.55,.018*sin(t*2.3),.65+.54*cos(t*3.1));
      at(tx-10,ty-6,-tap*.092,0,0,()=>{
        clip('M'+(tx-13)+' '+(ty-10)+' h24 v14 h-24Z',image);
      });
      spot('work',111,116,22);
    } else if(frame===5){
      const arc=Math.max(0,sin(p*PI*4));
      const spring=id==='rabbit'||id==='owl'?6.5:3.1;
      at(77,138,-.028*arc,arc*2,-spring*arc, image);
      glimmer(bx,by-9,arc);
    } else {
      action();
    }
    g.restore();
    return spots;

    // Wrist travel is constrained by the short forearms. Keep the weight
    // and its grips rigid. Only the shoulder and hip joins take up the
    // difference between the braced feet, moving elbows and counter-nod.
    function gripMotion(lift, nod) {
      const [neck, shoulder, wrist, hip]=grips[id];
      const pixels=canvas.height/155;
      const drawBand=(a,b,da,db)=>{
        const sy=Math.max(top,a), ey=Math.min(141,b);
        if(ey<=sy)return;
        const upper=Math.round((sy+4+da)*pixels);
        const lower=Math.round((ey+4+db)*pixels);
        g.drawImage(source,x,y+(sy-top)/scale,w,(ey-sy)/scale,
          (left+5.5)*pixels,upper,w*scale*pixels,lower-upper);
      };
      g.save();
      g.setTransform(1,0,0,1,0,0);
      drawBand(top,neck,nod,nod);
      drawBand(neck,shoulder,nod,-lift);
      drawBand(shoulder,wrist,-lift,-lift);
      drawBand(wrist,hip,-lift,0);
      drawBand(hip,141,0,0);
      g.restore();
    }
    function action() {
      const cycles=(start,step,n,span)=>Array.from({length:n},(_,i)=>{
        const q=(p-start-i*step)/span;
        return lob(q,0,.42,.56,1);
      });
      if(name==='bag'){
        const hit=Math.max(...cycles(.18,.28,2,.22));
        const wind=Math.max(...cycles(.05,.28,2,.22));
        const follow=hit-.43*wind;
        // The pad rocks about the base. The shoulder leans into the strike.
        const seam=x=>'M'+x+' 0 H150 V150 H'+(x-12)+' V'+(punchY+12)+' L'+x+' '+punchY+'Z';
        at(56,138,.041*follow,0,0,()=>clip(seam(punchX+2),image,true));
        at(117,138,.052*follow,0,0,()=>clip(seam(punchX),image));
        glimmer(punchX-5,punchY-7,hit);
        return;
      }
      if(name==='snack' || name==='sip'){
        const bite=Math.max(...cycles(.37,.16,3,.145));
        const swallow=lob(p,.11,.44,.6,.87);
        const eat=name==='snack';
        const effort=eat?bite:swallow;
        // Keep the muzzle and held object together throughout the bite.
        lean(hx,hy+17,(eat?.043:-.054)*effort,effort*2.7+.3,.55*effort);
        if(eat){
          const crumb=(p*6.25+.51)%1;
          if(p>.42&&p<.89)dot(hx+14+3*crumb,hy-19+crumb*12,1-crumb*.63,'#c27b3f');
        }
        return;
      }
      const press=Math.max(...cycles(.07,.245,3,.24));
      const buttons=sin(t*12.8);
      const phone=name==='phone';
      const weight=name==='lift';
      const raise=phone?lob(t%2.1,.42,.74,.92,1.27):0;
      const pressHeight=id==='rabbit'||id==='lion'?3.4:4.7;
      const drive=weight?pressHeight*press:phone?1.8*raise:.83*buttons;
      const nod=weight?-1.35*press:phone?raise:1.04*sin(t*3.1/pace);
      gripMotion(drive,nod);
      if(phone)glimmer(hx+15,hy-15,raise);
      if(weight)glimmer(hx+29,hy-9,press);
    }
  }
  return draw;
}
