// Coordinates stay in the approved artist's 1536 × 1024 sheet.
// A cut line follows the ink at each joint. Each joint has its own pivot.
(() => {
  'use strict';
  const {sin,cos,PI,max,min,abs,exp}=Math;
  const tau=2*PI, size=560, duration=24;
  const clamp=x=>max(0,min(1,x));
  const ease=x=>(x=clamp(x),x*x*(3-2*x));
  const ramp=(x,a,b)=>ease((x-a)/(b-a));
  const bump=(t,c,w)=>exp(-(((t-c)/w)**2));
  const drawings={
    curious:{
      at:0, label:'Curious', box:[102,7,345,487], origin:[267,485],
      face:[273,162,136,115], pivot:[280,264],
      jaw:'M100 266 L200 269 L213 267 C251 274 301 274 343 254 L360 260 L455 260',
      neck:'M214 244 L337 237 L343 263 Q284 279 214 272Z',
      ears:[[175,102],[328,74]],
      eyes:[[226,171,32,28,-.20,11,0,16,22],[336,151,27,26,-.21,-9,3,15,21]],
      bell:[310,294], paw:[289,446], other:[334,441],
      tail:'M112 408 L146 397 C163 438 185 441 228 427 Q265 416 267 445 Q267 472 223 489 L111 493Z',
      tailJoint:[154,434], tailSpot:[204,455]
    },
    happy:{
      at:3.52,label:'Happy',box:[551,4,404,483],origin:[760,477],
      face:[773,161,139,112],pivot:[783,262],
      jaw:'M551 250 L643 258 L670 264 L710 270 L718 268 C754 275 806 274 844 256 L875 270 L954 270',
      neck:'M719 249 L841 240 L843 263 Q786 282 718 275Z',
      ears:[[663,105],[819,70]],
      bell:[812,294],paw:[780,451],other:[831,448],
      tail:'M554 262 L674 263 L674 313 L644 334 L638 387 Q634 414 642 436 L555 440Z',
      tailJoint:[639,407],tailSpot:[598,330]
    },
    five:{
      at:6.32,label:'High-five',box:[58,515,383,500],origin:[251,1006],
      face:[254,700,137,111],pivot:[265,790],
      ears:[[137,645],[298,588]],
      eyes:[[208,702,34,29,-.29,14,-3,17,22],[312,657,28,29,-.26,-9,7,17,22]],
      bell:[306,811],paw:[386,738],other:[289,980],
      tail:'M60 835 H165 L163 871 Q123 914 144 950 Q151 987 171 998 L60 1003Z',
      tailJoint:[143,966],tailSpot:[102,910]
    },
    work:{
      at:9.44,label:'Work',box:[477,546,500,464],origin:[724,995],
      face:[743,724,134,104],pivot:[715,809],
      jaw:'M478 792 L642 797 L655 794 C686 813 727 827 773 825 L805 828 L980 822',
      neck:'M663 773 L765 802 L765 829 Q708 826 652 800Z',
      ears:[[673,620],[824,639]],
      eyes:[[721,731,36,33,.31,15,9,18,23],[831,736,28,30,.31,-13,11,16,22]],
      bell:[746,850],paw:[735,943],other:[779,929],
      tail:'M480 804 H582 L565 920 L563 942 L582 974 L484 987Z',
      tailJoint:[564,953],tailSpot:[520,894]
    },
    play:{
      at:13.92,label:'Play',box:[1023,538,488,476],origin:[1268,1001],
      face:[1287,805,133,103],pivot:[1272,883],
      ears:[[1186,710],[1350,699]],
      eyes:[[1254,816,36,31,.34,19,10,17,21],[1358,802,26,32,.31,-11,12,15,21]],
      bell:[1263,923],paw:[1386,901],other:[1253,967],
      tail:'M1024 542 H1199 V639 L1110 655 L1106 696 L1079 710 L1024 705Z',
      tailJoint:[1092,697],tailSpot:[1072,615]
    },
    sleep:{
      at:18.4,label:'Sleep',box:[1040,100,461,377],origin:[1269,465],
      face:[1323,291,138,104],pivot:[1316,374],
      ears:[[1257,171],[1436,212]],bell:[1227,360],paw:[1361,400],other:[1291,386]
    }
  };
  const names=Object.keys(drawings);
  function scene(seconds){
    const t=((seconds%duration)+duration)%duration;
    const i=names.findLastIndex(key=>drawings[key].at<=t);
    const key=names[i],start=drawings[key].at,end=drawings[names[i+1]]?.at??duration;
    return {key,t:t-start,left:end-t};
  }
  function create(canvas,art,Path){
    const g=canvas.getContext('2d',{alpha:true});
    const paths=new Map();
    function path(d){
      if(!paths.has(d))paths.set(d,new Path(d));
      return paths.get(d);
    }
    function joint([x,y],r,dx,dy,paint){
      g.save();g.translate(x+dx,y+dy);g.rotate(r);g.translate(-x,-y);
      paint();g.restore();
    }
    function mask(d,fn,invert=false){
      g.save();
      if(invert)g.clip(path('M0 0 H1536 V1024 H0Z '+d),'evenodd');
      else g.clip(path(d));
      fn();g.restore();
    }
    function line(d,w,c='#241f1d'){
      g.lineWidth=w;g.strokeStyle=c;g.stroke(path(d));
    }
    function fill(d,c){g.fillStyle=c;g.fill(path(d));}
    function oval(x,y,rx,ry,c,r=0){
      g.beginPath();g.ellipse(x,y,rx,ry,r,0,tau);g.fillStyle=c;g.fill();
    }
    function shade(x,y,r,colors){
      const gr=g.createLinearGradient(x,y-r,x,y+r);
      colors.forEach((v,i)=>gr.addColorStop(i/(colors.length-1),v));
      return gr;
    }
    let frame,spots;
    function artLayer(){
      const [x,y,w,h]=frame.box;
      g.drawImage(art,x,y,w,h,x,y,w,h);
    }
    function target(kind,x,y,rx,ry=rx){
      const m=g.getTransform();
      spots.push({kind,x:(m.a*x+m.c*y+m.e)*size/canvas.width,y:(m.b*x+m.d*y+m.f)*size/canvas.height,rx,ry});
    }
    // The pupils move inside the original almond-shaped openings. Coordinates
    // are relative to each eye, so the ink, lashes and asymmetry stay in place.
    const apertures={
      curious:[
        'M-25 0 C-25 -26 15 -37 28 -8 C44 22 4 35 -17 22 Q-25 15 -25 0Z',
        'M-25 2 C-25 -29 14 -30 22 -4 C28 20 9 34 -15 24 Q-25 20 -25 2Z'
      ],
      five:[
        'M-27 0 C-27 -30 12 -39 31 -12 C49 14 9 35 -15 24 Q-28 18 -27 0Z',
        'M-27 0 C-27 -34 22 -32 25 -2 C28 22 6 36 -15 25 Q-27 18 -27 0Z'
      ],
      work:[
        'M-30 -2 C-30 -40 20 -42 33 -6 C47 32 5 43 -18 24 Q-29 15 -30 -2Z',
        'M-28 8 C-23 -29 16 -36 20 -5 Q23 31 -11 32 Q-31 34 -28 8Z'
      ],
      play:[
        'M-28 0 C-27 -36 24 -37 36 -1 C46 32 4 42 -17 24 Q-28 16 -28 0Z',
        'M-25 5 C-23 -32 20 -40 22 -6 Q24 28 -7 33 Q-28 32 -25 5Z'
      ]
    };
    function pupil(key,spec,blink,gaze,attention,glint){
      const [x,y,w,h,a,px,py,rx,ry]=spec;
      const i=frame.eyes.indexOf(spec);
      g.save();g.translate(x,y);
      const b=ramp(blink,.12,.92);
      if(b>.01){
        // Close both lids over the same gaze and clip the reflection with it.
        oval(0,0,w+5,h+5,shade(0,0,h,['#c6bbbb','#c0b6b5','#c6bdbb']),a);
        g.rotate(a);
        g.beginPath();
        g.moveTo(-w+4,3);
        g.quadraticCurveTo(0,-h*(1.9-1.28*b),w-4,2);
        g.lineWidth=6.5;g.strokeStyle='#241f1d';g.stroke();
        g.quadraticCurveTo(0,h*(1.97-2.59*b),-w+4,3);
        g.clip();
        g.rotate(-a);
      }
      if(b<.98){
        g.clip(path(apertures[key][i]));
        const center=i?-3:5;
        const cx=px+(center-px)*attention+gaze[0]*8;
        const cy=py+(-1-py)*attention+gaze[1]*6;
        g.fillStyle=shade(0,0,h,['#c1d35e','#d4e478','#e1e98e']);
        g.fillRect(-42,-40,84,80);
        oval(cx,cy,rx+attention*2.7,ry+attention*1.6,'#1c1917',a*.7);
        oval(cx-6,cy-9,4.6*glint,4.6*glint,'#fffdf2');
      }
      g.restore();
    }
    function eyes(key,t,blink,gaze){
      const cycle=t%5.75;
      const engage=key==='work'?ramp(cycle,1.42,1.69)*(1-ramp(cycle,2.4,2.72)):
        key==='play'?ramp(cycle,1.46,1.7)*(1-ramp(cycle,2.08,2.34)):ramp(t,.08,.42);
      const glint=ramp(t,.08,.3);
      for(const eye of frame.eyes)pupil(key,eye,blink,gaze,engage,glint);
    }
    function bell(swing){
      const [x,y]=frame.bell;
      oval(x-5+2*sin(swing),y-5,4.35,4.35,'#fff8df');
    }
    function twitch(t,paint){
      // A tiny independent flick of the free ear, damped on the return.
      const k=t%4.66;
      const a=.076*bump(k,.68,.085)-.038*bump(k,.84,.092)+.024*bump(k,1.05,.11);
      if(abs(a)<.001){paint();return;}
      const [x,y]=frame.ears[1];
      const cap=frame===drawings.curious?'M266 5 H388 V98 L315 75 L268 69Z':
        frame===drawings.happy?'M764 4 H890 V85 L815 74 L766 66Z':
        frame===drawings.work?'M769 555 H894 V663 L831 631 L775 613Z':
        'M233 514 H365 V605 L313 589 L245 577Z';
      mask(cap,paint,true);
      joint([x,y],a,0,2.1,()=>mask(cap,paint));
    }
    // Trace the original raised arm to the elbow, retaining its shaded fur and pads.
    const waveArm='M336 778 Q346 766 351 746 C346 710 361 700 378 701 Q393 689 409 701 L439 720 V811 L369 811Z';
    const behindArm='M342 766 L346 744 C341 710 363 696 378 701 L391 694 L412 698 L439 720 V803 L369 803Z';
    const toy='M1286 903 Q1350 871 1384 873 H1449 L1517 955 V1016 H1328 L1336 944 L1283 940Z';
    const yarn='M1340 955 L1351 935 L1368 923 Q1390 930 1416 919 L1438 912 L1502 950 V1013 H1340Z';
    const battingPaw='M1281 901 Q1349 871 1385 873 H1438 L1413 916 Q1395 925 1368 921 L1355 928 L1343 941 H1281Z';
    const typingPaw='M672 906 Q689 925 704 911 L754 922 L780 942 L767 960 L722 966 L694 953Z';
    const farPaw='M741 916 Q774 889 805 915 L796 945 L766 947Z';
    const keys='M693 957 L738 930 L800 929 L788 972 L691 970Z';
    function flickTail(k,t){
      if(k==='happy')return .102*sin(4.5*t)-.058*sin(t*2.8);
      if(k==='work')return .086*sin(3.2*t)+.04*sin(7*t);
      if(k==='play')return .115*sin(t*4.77)+.035*sin(t*9);
      return 0;
    }
    function tail(r){
      joint(frame.tailJoint,r,0,0,()=>{
        mask(frame.tail,artLayer);
        target('play',...frame.tailSpot,48,42);
      });
    }
    function wave(a,reach=0,wash=false,swipe=false){
      // Only reveal the small piece of cheek normally behind the paw.
      fill('M336 757 L342 707 L367 696 L381 697 Q373 732 340 759Z','#fcf0e9');
      line('M338 761 Q376 730 381 697',5.7);
      if(wash && reach){
        // Cover the outside of the bent wrist, with a round elbow.
        oval(363,790,33,33,'#241f1d');
        oval(362,790,29,29,'#b3a8a6');
      }
      joint([359,796],a+(wash?-.83:swipe?.48:.29)*reach,0,0,()=>{
        if(reach && !wash){
          g.translate(359,796);
          g.scale(1+.16*reach,1+.16*reach);
          g.translate(-359,-796);
        }
        mask(waveArm,artLayer);
        target('five',386,737,51,54);
      });
      if(wash && reach) {
        oval(364,788,27,24,'#baaead');
        fill('M340 773 Q365 792 391 783 Q390 805 355 799Z','#777173');
      }
    }
    function type(t){
      const tap=(phase)=>-9*ramp(sin(t*13.8+phase),-.45,.98)*(1-ramp(sin(3*t),.55,.97));
      const l=tap(0),r=tap(PI*.88);
      mask(keys,()=>{
        fill(keys,'#555f72');
        line('M697 962 L791 965 M718 954 L791 957 M766 943 L789 945',2.2,'#262832');
      });
      joint([784,908],-.01*r,0,r,()=>mask(farPaw,artLayer));
      joint([692,908],l*.012,0,l*.28,()=>mask(typingPaw,artLayer));
    }
    function play(t,blink,gaze,{swat=1,stretch}={}){
      const cycle=t%1.94;
      const windup=ramp(cycle,0,.54)*(1-ramp(cycle,.55,.73));
      const push=ramp(cycle,.65,.95)*(1-ramp(cycle,.95,1.94));
      // Keep the paw and ball from the drawing. The paw leads and the yarn
      // follows, with the loose end remaining on the floor.
      const roll=18*swat*push;
      tail(flickTail('play',t));
      mask(frame.tail,()=>mask(toy,artLayer,true),true);
      if(stretch===undefined)joint([1394,958],0,roll,-2*sin(push*PI),()=>{
        // Complete the hidden top edge as the paw comes off the ball.
        fill('M1355 933 Q1382 899 1422 920 L1412 941Z','#ff7066');
        line('M1376 916 L1387 925 M1391 914 L1403 924 M1400 918 L1406 914',2.6,'#81332f');
        line('M1356 930 Q1382 900 1421 920',5.5);
        mask(yarn,artLayer);
        target('play',1394,959,57);
      });
      const reach=stretch??0;
      if(stretch!==undefined){
        // The lifted paw normally hides this short section of the chest.
        fill('M1270 895 L1326 894 L1331 926 L1305 935 L1270 922Z','#b7acaa');
        line('M1273 920 Q1286 930 1317 935',5.5);
      }
      joint([1286,926],stretch===undefined?-.116*swat*windup+.007*push:.29+.14*reach,reach*16,0,()=>{
        mask(battingPaw,artLayer);
        target('five',1387,905,46);
      });
      if(stretch!==undefined && reach>.32)blink=1;
      mask('M1250 762 H1418 L1425 866 L1381 877 Q1326 900 1303 901 L1286 927 L1253 937 L1188 882 L1172 858Z',artLayer);
      eyes('play',t,blink,gaze);
      target('happy',...frame.face);
      for(const ear of frame.ears)target('happy',...ear,53);
      target('five',...frame.other,44);
    }
    function sleepBreath(t){
      // Only the rib cage rises. Chin, whiskers, paws and tucked tail stay at rest.
      const back='M1038 170 H1200 L1201 233 L1184 266 L1130 313 L1039 350Z';
      const rise=2.2*(1-cos(t*1.93));
      mask(back,artLayer,true);
      joint([1052,345],-rise/152,-rise*.75,0,()=>{
        mask('M1038 169 H1203 L1205 237 L1188 271 L1133 319 L1039 354Z',artLayer);
      });
      mask('M1200 170 H1499 V386 L1220 369 L1186 276 L1202 235Z',artLayer);
      target('happy',...frame.face);target('happy',1124,323,84,108);
      target('happy',...frame.ears[0],59);target('happy',...frame.ears[1],59);
      target('five',...frame.paw,49);target('five',...frame.other,40);
    }
    function draw(key,t,options={}){
      frame=drawings[key];
      const {still=false,gaze=[0,0],leaving=0,comfort=false}=options;
      const [x0,y0]=frame.origin;
      const [x,y,w,h]=frame.face;
      const pat=key==='happy',five=key==='five',playful=key==='play',sleep=key==='sleep',work=key==='work';
      const jaw=frame.jaw+' L1520 0 H0Z';
      const settle=comfort && pat ? ramp(t,0,.68)*(1-ramp(t,2.1,2.87)) : 0;
      const angle=flickTail(key,t)*(1-settle)+settle*(.16+.023*sin(t*3));
      const touch=sin(t*5.4);
      const breath=sin(t*(sleep?1.95:2.55));
      const look=t%6.8;
      const tip=key==='curious'?ramp(look,.1,.91)*(1-ramp(look,1.93,2.87)):0;
      const nod=pat?(bump(t,.38,.2)+.76*bump(t,1.26,.24)):0;
      const waveTime=t%4.5;
      const wag=five?.105*(.5-.5*cos(waveTime*7.9))*(1-ramp(waveTime,1.58,2.4)):0;
      const rot=still?0:(work?.038*sin(t*2.8):.027*breath)
        +tip*.105-(pat?.056*touch*(1-settle):0)-.04*nod+.047*gaze[0]-.087*settle;
      const lift=still?0:(work?2.3:3.1)*breath+nod*8+6*leaving+3*gaze[1];
      const drift=still?0:3*gaze[0]+(sleep?0:1.55*sin(t*2.78));
      const blink=still?0:max(ramp(leaving,.28,.82),
        ...[1.46,3.54,5.75].map(c=>bump(t%7,c,.081)));
      spots=[];
      g.save();g.setTransform(1,0,0,1,0,0);
      g.clearRect(0,0,canvas.width,canvas.height);
      g.scale(canvas.width/size,canvas.height/size);
      g.translate(280-x0,522-y0);
      g.lineJoin='round';g.lineCap='round';
      if(options.stretch===undefined && (still || (t<=.08 && !leaving))){
        artLayer();
        for(const ear of frame.ears)target('happy',...ear,53);
        if(sleep)target('happy',1124,323,84,108);
        if(work)target('work',872,912,76,68);
        if(frame.tailSpot)target('play',...frame.tailSpot,48,42);
        if(playful)target('play',1394,959,54);
        target('happy',x,y,w,h);
        target('five',...frame.paw,46);
        target('five',...frame.other,38);
      }else if(sleep){
        sleepBreath(t);
      }else if(five){
        mask(behindArm,()=>twitch(t,artLayer),true);
        target('happy',...frame.face);
        for(const ear of frame.ears)target('happy',...ear,53);
        // The paw overlaps her cheek. The player resolves the last matching hit.
        if(options.wash){
          eyes(key,t,options.reach>.4?1:blink,gaze);
          wave(wag,options.reach,true);
        } else {
          wave(wag,options.reach,false,options.swipe);
          eyes(key,t,blink,gaze);
        }
        target('play',...frame.tailSpot,52);
        target('five',...frame.other,36,35);
      }else if(playful){
        play(t,blink,gaze,options);
      }else{
        const excluded=[jaw];
        if(key!=='curious')excluded.push(frame.tail);
        if(work)excluded.push(typingPaw,farPaw);
        const body=i=>i===excluded.length?artLayer():mask(excluded[i],()=>body(i+1),true);
        if(key!=='curious')tail(angle);
        body(0);
        if(frame.neck)fill(frame.neck,'#188779');
        if(key==='curious')target('play',...frame.tailSpot,52);
        if(work)type(t);
        bell(breath);
        target('five',...frame.paw,44,38);
        target('five',...frame.other,36,35);
        if(work)target('work',872,912,76,68);
        joint(frame.pivot,rot,drift,lift,()=>{
          const paint=()=>mask(jaw,()=>mask(frame.tail,artLayer,true));
          if(settle>.2)paint(); else twitch(t,paint);
          if(pat)line('M700 264 C747 277 808 275 851 253',5.2);
          if(work)line('M645 786 C684 817 751 833 793 822',5);
          if(key==='curious')line('M193 260 C233 276 304 277 349 251',5.1);
          if(frame.eyes)eyes(key,t,blink,gaze);
          target('happy',x,y,w,h);
          for(const [ex,ey] of frame.ears)target('happy',ex,ey,53,60);
        });
      }
      g.restore();
      return spots;
    }
    return draw;
  }
  function timing(t,left=Infinity) {
    // A blink or a dip cues the cut. Never interpolate different silhouettes.
    return {leaving:ramp(left,.18,0)};
  }
  globalThis.Kiki={size,duration,names,drawings,scene,create,timing};
})();
