// 차려입기: 있는 모델에 몸 비율 · 옷 · 얼굴 · 소품을 코드로 더한다. 새 모델 파일은 없다.
//   몸: 뼈의 자리와 굵기만 바꾼다(머리 작게, 어깨 넓게, 다리 길이, 배)
//   옷: 윗옷의 '쉬는 자세 자리'를 보고 그 위에 재킷 깃 · 조끼 · 끈 · 반짝이를 그린다. 그림 파일이 아니라 공식이라 가까이서도 깨끗하다
//   얼굴: 얼굴 그림 위에 콧수염 · 주름 · 볼을 덧그린다. 실제 사람을 본뜨지 않았다
//   소품: 중절모 · 등산 모자 · 안경 · 머리에 쓰는 마이크 · 배낭(도형으로 빚은 것)
(function(){
  'use strict';
  var T3 = THREE, CAST = Avatar.CAST, CALM = matchMedia('(prefers-reduced-motion:reduce)').matches, TIME = {value: 0}, DONE = {};
  var lin = function(h, k){ return new T3.Color(h).convertSRGBToLinear().multiplyScalar(k == null ? .78 : k); };
  var ramp = (function(){ var t = new T3.DataTexture(new Uint8Array([150, 205, 255, 255]), 4, 1, T3.LuminanceFormat); t.minFilter = t.magFilter = T3.LinearFilter; t.needsUpdate = true; return t; })();
  // ── 차림표 ───────────────────────────────────────
  //   build: head 머리 크기, sh 어깨 넓히기(m), leg 다리 굵기, long 다리 길이, arm 팔 굵기, belly 배(뼈), tall 키
  //   top: k 1 재킷 · 2 조끼 · 3 셔츠와 가슴 끈 · 4 등산 재킷 · 5 꽃무늬, i 안쪽(0 셔츠 1 넥타이 2 나비넥타이 3 풀어헤친 깃과 목걸이), a 바탕 b 깃/둘째 색 e 안쪽 d 쇠붙이, sp 반짝이, slim 몸통 · arm 소매 굵기, belly 배, tuck 밑단, cut 밑단 자르기
  var SPEC = {
    '@hood': {build: {head: .95, sh: .012, leg: 1.1, long: 1.02}},
    '@street': {build: {head: .96, sh: .016, long: 1.02}},
    noir: {build: {head: .9, sh: .022, leg: 1.12, long: 1.05, arm: 1.06}, top: {k: 3, a: '#17151c', b: '#3a3842', d: '#d7dbe6', e: '#17151c', slim: .8, arm: .8, cut: .06, noHood: 1}, face: {brow: 1.25}, props: ['headset']},
    ivory: {build: {head: .9, sh: .024, leg: 1.12, long: 1.05, arm: 1.04}, top: {k: 1, i: 3, a: '#f4f0e8', b: '#e2ddd2', e: '#1b1a20', d: '#cfd3dc', slim: .86, arm: .84, tuck: .1, noHood: 1, sq: '#1b1a20'}, bot: '#f1ede4', face: {brow: 1.2}, props: ['headset']},
    // 무대의상
    prince: {build: {head: .9, sh: .026, leg: 1.12, long: 1.06, arm: 1.05}, top: {k: 1, i: 3, a: '#1f3a86', b: '#e9c46a', e: '#f6f2ea', d: '#f2c44e', slim: .84, arm: .82, cut: .075, noHood: 1, sq: '#f2c44e'}, bot: '#f1ede4', face: {brow: 1.2}, props: ['headset']},
    silver: {build: {head: .9, sh: .024, leg: 1.12, long: 1.06, arm: 1.05}, top: {k: 1, i: 3, a: '#aab4c8', b: '#17151c', e: '#17151c', d: '#ffffff', sp: 1, slim: .84, arm: .82, cut: .075, noHood: 1, sq: '#ffffff'}, bot: '#1b1a20', face: {brow: 1.2}, props: ['headset']},
    crimson: {build: {head: .9, sh: .024, leg: 1.12, long: 1.05, arm: 1.06}, top: {k: 3, a: '#a3142c', b: '#17151c', d: '#f0d48a', e: '#17151c', sp: .5, slim: .8, arm: .8, cut: .05, noHood: 1}, bot: '#1b1a20', face: {brow: 1.2}, props: ['headset']},
    snow: {build: {head: .9, sh: .02, leg: 1.1, long: 1.05, arm: 1.03}, top: {k: 3, a: '#eef0f6', b: '#8fb7f0', d: '#ffffff', e: '#ffffff', sp: .7, slim: .82, arm: .8, cut: .05, noHood: 1}, bot: '#eef0f6', face: {brow: 1.15}, props: ['headset']},
    starlet: {top: {k: 3, a: '#f7a8c8', b: '#ffffff', d: '#fff3c4', e: '#ffffff', sp: 1, slim: .86, arm: .8, cut: .14, noHood: 1}, bot: '#ffffff', props: ['headset']},
    onyx: {top: {k: 3, a: '#1a1820', b: '#c9ccd8', d: '#ffffff', e: '#1a1820', sp: .8, slim: .84, arm: .78, cut: .14, noHood: 1}, bot: '#1a1820', props: ['headset']},
    lilac: {top: {k: 3, i: 0, a: '#b9a5f0', b: '#ffffff', d: '#fff3c4', e: '#ffffff', sp: 1, slim: .9, arm: .84, cut: .12, noHood: 1}, bot: '#8f7ad6', props: ['headset']},
    ember: {top: {k: 1, i: 0, a: '#e23b3b', b: '#17151c', e: '#17151c', d: '#f2c44e', sp: 1, slim: .85, arm: .8, cut: .09, noHood: 1, sq: '#f2c44e'}, bot: '#17151c', props: ['headset']},
    trot: {build: {head: .97, sh: .016, leg: 1.2, long: .95, arm: 1.12}, top: {k: 1, i: 3, a: '#c2183c', b: '#1a1418', e: '#1d1a22', d: '#f2c44e', sp: 1, slim: .93, arm: .84, belly: .055, tuck: .05, noHood: 1, sq: '#f6e9b8'}, hair: [.055, .56, .12, 1.2], face: {tone: '#f0d2ba', lines: .4, cheek: .28, brow: 1.5, stub: .1}, props: ['headset']},
    gent: {build: {head: .97, sh: .012, leg: 1.18, long: .96, arm: 1.08}, top: {k: 2, i: 1, a: '#5b4636', b: '#3c2f27', e: '#f3ecdf', d: '#e0b352', t: '#8a2434', slim: .9, arm: .82, belly: .06, noHood: 1}, hair: [.07, .5, .1, 1.5], face: {tone: '#efd0b8', lines: .6, cheek: .2, brow: 1.4, must: '#c9c6c2'}, props: ['fedora', 'glasses']},
    hiker: {build: {head: .98, sh: .014, leg: 1.24, long: .92, arm: 1.16}, top: {k: 4, a: '#e2502a', b: '#2a2c33', e: '#23252b', d: '#dfe4ea', slim: 1.04, arm: 1.0, belly: .13}, hair: [.07, .5, .1, 1.5], face: {tone: '#eccaae', lines: .45, cheek: .36, brow: 1.6, stub: .12}, props: ['bucket', 'pack']},
    // 성인나이트의 손님(그림으로만 나온다)
    flower: {build: {head: .98, sh: -.008, leg: 1.2, long: .93, arm: 1.06}, top: {k: 5, a: '#b3246a', b: '#ffd25e', e: '#ff8fb0', d: '#fff4d2', belly: .05, arm: .9, noHood: 1}, face: {tone: '#f2d6c2', lines: .4, cheek: .34}, props: ['visor']},
    flower2: {build: {head: .98, sh: -.008, leg: 1.2, long: .93, arm: 1.06}, top: {k: 5, a: '#2a4fa8', b: '#ffe9a8', e: '#ff7a59', d: '#ffffff', belly: .05, arm: .9, noHood: 1}, face: {tone: '#f2d6c2', lines: .4, cheek: .34}, props: []}
  };
  // ── 몸 비율 ─────────────────────────────────────
  function shape(A, c, b){ var H = A.x.hum, B = function(n){ return H[n] != null ? c.by[H[n]] : null; }, n;
    if (b.head && B('head')) B('head').scale.setScalar(b.head);
    ['left', 'right'].forEach(function(s){ var q = B(s + 'Shoulder'), u = B(s + 'UpperLeg'), l = B(s + 'LowerLeg'), f = B(s + 'Foot'), a = B(s + 'UpperArm'), h = B(s + 'Hand');
      if (b.sh && q) q.position.x += (q.position.x < 0 ? -1 : 1) * b.sh;
      if (b.leg && u) { u.scale.set(b.leg, 1, b.leg); if (f) { var k = 1 / Math.sqrt(b.leg); f.scale.set(k, 1, k); } }
      if (b.long) { if (l && f && s === 'left' && B('hips')) B('hips').position.y += (b.long - 1) * (Math.abs(l.position.y) + Math.abs(f.position.y)); if (l) l.position.y *= b.long; if (f) f.position.y *= b.long; }
      if (b.arm && a) { a.scale.set(1, b.arm, b.arm); if (h) h.scale.set(1, 1 / b.arm, 1 / b.arm); } });
    if (b.belly && B('spine') && B('chest')) { B('spine').scale.set(1 + b.belly * .6, 1, 1 + b.belly); B('chest').scale.set(1 / (1 + b.belly * .6), 1, 1 / (1 + b.belly)); } }
  function restAt(A, i){ var N = A.parser.json.nodes; if (!A.par) { A.par = {}; N.forEach(function(q, k){ (q.children || []).forEach(function(x){ A.par[x] = k; }); }); } var p = new T3.Vector3(); while (i != null) { var t = N[i].translation || [0, 0, 0]; p.x += t[0]; p.y += t[1]; p.z += t[2]; i = A.par[i]; } return p; }
  // ── 윗옷 ────────────────────────────────────────
  // 후드와 끈 떼기: 몸통 · 소매와 따로 떨어진 조각 가운데 목 위에 있는 것과 가느다란 것
  function noHood(g){ if (g.userData.nh) return g.userData.nh; var ix = g.index.array, P = g.attributes.position, n = P.count, par = new Int32Array(n), i, f = function(i){ while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }; for (i = 0; i < n; i++) par[i] = i; for (i = 0; i < ix.length; i += 3) { var a = f(ix[i]); par[f(ix[i + 1])] = a; par[f(ix[i + 2])] = a; }
    var C = {}; for (i = 0; i < n; i++) { var r = f(i), q = C[r] || (C[r] = [9, 9, -9, -9]), x = Math.abs(P.getX(i)), y = P.getY(i); q[0] = Math.min(q[0], y); q[1] = Math.min(q[1], x); q[2] = Math.max(q[2], x); q[3] = Math.max(q[3], P.getX(i)) ; q[4] = Math.min(q[4] == null ? 9 : q[4], P.getX(i)); }
    var keep = []; for (i = 0; i < ix.length; i += 3) { var c = C[f(ix[i])], off = c[2] < .2 && (c[0] > 1.36 || c[3] - c[4] < .06); if (!off) keep.push(ix[i], ix[i + 1], ix[i + 2]); } var g2 = g.clone(); g2.setIndex(keep); return g.userData.nh = g2; }
  var VS = 'varying vec3 vR;uniform vec4 wB;uniform vec4 wS;uniform float wNk;void wearShape(inout vec3 p){float ax=abs(p.x),arm=smoothstep(wB.z-.01,wB.z+.07,ax),cl=wNk*smoothstep(wB.x-.085,wB.x-.015,p.y)*(1.-arm);p.xz*=1.-.4*cl;p.y+=.012*cl;float nk=smoothstep(wB.x,wB.x-.12,p.y),k=mix(1.,wS.x,(1.-arm)*nk);p.x*=k;p.z=(p.z+.01)*k-.01;float ka=mix(1.,wS.y,arm),ya=wB.x-.052;p.y=(p.y-ya)*ka+ya;p.z*=ka;float by=wB.y+.12,gq=(p.y-by)/.14,g=exp(-gq*gq)*(1.-arm),fr=smoothstep(.07,-.1,p.z);p.z-=wS.z*g*fr;p.x*=1.+wS.z*g*1.3;float hem=smoothstep(wB.y+.03,wB.y-.12,p.y)*(1.-arm);p.x*=1.-wS.w*hem;p.z=(p.z+.01)*(1.-wS.w*hem)-.01;}';
  var FS = ['varying vec3 vR;uniform float wT,wK,wI,wLm,wSp,wCut;uniform vec4 wB;uniform vec3 wA,wC,wE,wD,wSk,wTi,wSq;',
    'float wh(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453);}',
    'void wearPaint(inout vec4 dc,inout vec3 glow){vec3 r=vR;float ax=abs(r.x),y=r.y,neck=wB.x,hip=wB.y,ch=mix(hip,neck,.62);',
    ' float lum=dot(dc.rgb,vec3(.3,.59,.11)),sh=clamp(mix(1.,lum/wLm,.55),.6,1.12);bool arm=ax>wB.z+.05,front=r.z<-.005;vec3 c=wA;float sp=0.,mt=0.;',
    ' if(wK<2.5){bool vest=wK>1.5;float yb=hip+(vest?.2:.15),yn=neck-.005,tv=clamp((y-yb)/(yn-yb),0.,1.),vw=.085*pow(tv,.8),lw=vest?0.:.052*smoothstep(0.,.3,tv)*(1.-.5*smoothstep(.5,1.,tv));sp=1.;',
    '  if(!vest&&wCut>0.&&!arm&&y<hip+wCut)discard;','  bool inV=!arm&&front&&y>yb&&ax<vw,inner=inV;',
    '  if(vest){float edge=mix(wB.z+.055,.118,smoothstep(ch-.06,neck-.03,y));if(arm||ax>edge)inner=true;else if(!front)c=wC;float hemY=hip-.035-(front?.05*smoothstep(.11,.0,ax):0.);if(!arm&&y<hemY)discard;',
    '   if(!inner&&front){c*=1.-.16*step(.82,fract((r.x+y*.6)*70.))-.1*step(.82,fract((r.x-y*.6)*70.));if(y<yb){c*=1.-.4*smoothstep(.003,.0,abs(r.x));float by=fract((yb-.012-y)/.048);if(ax<.011&&y>hip-.02&&length(vec2(r.x,(by-.5)*.048))<.0095){c=wD;mt=1.;}float cy=yb-.07-.028*sin(3.1416*clamp(-r.x/.1,0.,1.));if(r.x<0.&&r.x>-.1&&abs(y-cy)<.0035){c=wD;mt=1.;}}}',
    '   if(arm&&abs(ax-(wB.z+.15))<.009)c=wC;}',
    '  if(inner){c=wE;sp=0.;if(inV){',
    '    if(wI<.5){c*=1.-.3*smoothstep(.0025,.0,abs(r.x));if(ax<.007&&length(vec2(r.x,(fract(y/.05)-.5)*.05))<.006)c*=.55;}',
    '    else if(wI<1.5){float tw=y>yn-.04?.02:.014+.014*(1.-tv);if(ax<tw){c=wTi*(1.+.25*step(.5,fract((r.x+y)*40.)));}}',
    '    else if(wI<2.5){float yc=yn-.03;if(ax<.05&&abs(y-yc)<.007+ax*.38)c=ax<.009?wTi*.7:wTi;else{c*=1.-.3*smoothstep(.0025,.0,abs(r.x));}}',
    '    else{float sv=.055*clamp((y-(yn-.13))/.13,0.,1.);if(ax<sv)c=wSk;float cd=abs(length(vec2(r.x,y-(yn+.012)))-.1);if(cd<.0048&&y<yn-.02){c=wD*(.75+.5*step(.5,fract(atan(r.x,yn-y)*26.)));mt=1.;}}',
    '   }}else if(!vest&&!arm&&front&&y>yb&&ax<vw+lw){c=wC*(1.-.3*smoothstep(.007,.0,vw+lw-ax));sp=0.;}',
    '  else if(!vest&&!arm&&front&&y<=yb){c*=1.-.35*smoothstep(.003,.0,abs(r.x-.006));if(length(vec2(r.x+.012,y-(yb-.03)))<.011||length(vec2(r.x+.012,y-(yb-.095)))<.011){c=wD;mt=1.;sp=0.;}}',
    '  if(!vest&&!arm&&front&&r.x<-.062&&r.x>-.118&&y>ch+.025&&y<ch+.052+.03*(1.-abs(r.x+.09)/.028)*step(abs(r.x+.09),.028)){c=wSq;sp=0.;}',
    '  if(!vest&&arm&&ax>wB.w+.008){c=wE;sp=0.;}}',
    ' else if(wK<3.5){sp=wSp;float sv=wI*.05*clamp((y-(neck-.13))/.13,0.,1.)-.02*(1.-wI);if(!arm&&front&&ax<sv)c=wSk;else if(!arm&&front&&ax<sv+.014&&y>neck-.13)c=wA*1.5;if(!arm&&y<hip+wCut)discard;',
    '  if(!arm){float st=0.;float e1=abs(y-ch)-.016,e2=abs(ax-.078)-.013,e3=abs(y-(hip+.115))-.011;if(e1<0.)st=max(st,1.+e1*30.);if(e2<0.&&y>ch)st=max(st,1.+e2*30.);if(e3<0.)st=max(st,1.+e3*30.);if(st>0.){c=wC*(st>.9?1.35:1.);if(fract((ax+y)*42.)<.2&&st<.75)c=wD*.5;}',
    '   if(front){float rd=abs(length(vec2(r.x,y-ch))-.026);if(rd<.0065){c=wD;mt=1.;}if(abs(ax-.078)<.017&&abs(y-(ch+.075))<.011){c=wD;mt=1.;}if(ax<.014&&abs(y-(hip+.115))<.015){c=wD;mt=1.;}}}}',
    ' else if(wK<4.5){bool up=arm?ax<wB.z+.2:y>ch-.02;c=up?wA:wC;if(arm&&ax>wB.w-.07)c=wA;float ln=arm?abs(ax-(wB.z+.2)):abs(y-(ch-.02));if(ln<.005){c=wD;mt=.6;}',
    '  if(!arm){if(abs(ax-.1)<.019&&y>hip+.16&&y<neck-.01)c=wE;if(front&&abs(y-(ch+.02))<.008&&ax<.1)c=wE;if(front&&ax<.0045)c=wD*.45;if(front&&ax<.012&&abs(y-(neck-.07))<.014){c=wD;mt=1.;}if(front&&y<ch-.07&&y>ch-.078&&ax>.03&&ax<.085)c=wD*.5;}}',
    ' else{vec2 q=vec2(r.x+r.z*.8,y)*15.;vec2 id=floor(q);float h=wh(vec3(id,1.)),h2=wh(vec3(id,5.));vec2 f=fract(q)-.5-(vec2(h,h2)-.5)*.3;float d=length(f),pt=d*(1.+.28*cos(5.*atan(f.y,f.x)+h*6.));if(pt<.33)c=h>.5?wC:wE;if(d<.09)c=wD;}',
    ' c*=sh;if(sp>0.&&wSp>0.){vec3 q=r*230.;vec3 id=floor(q);float h=wh(id),h2=wh(id+7.3),f=clamp(1.5-fwidth(q.x)*1.6,0.,1.),tw=pow(.5+.5*sin(wT*(1.+1.6*h2)+h*6.283),8.);c*=1.+(h-.4)*.34*wSp*f;glow+=mix(wA,vec3(1.,.92,.8),.7)*wSp*f*step(.8,h)*tw*1.1;}',
    ' if(mt>0.)glow+=c*mt*.22*(.6+.4*sin(wT*1.3+r.x*60.+y*45.));dc.rgb=c;}'].join('\n');
  function tailor(m, t, U0, skin){ var mat = m.material, U = {wT: TIME, wK: {value: t.k}, wI: {value: t.i || 0}, wLm: {value: t.lm || .8}, wSp: {value: t.sp || 0}, wCut: {value: t.cut || 0}, wNk: {value: t.noHood ? 1 : 0}, wB: {value: U0}, wS: {value: new T3.Vector4(t.slim || 1, t.arm || 1, t.belly || 0, t.tuck || 0)}, wA: {value: lin(t.a)}, wC: {value: lin(t.b || t.a)}, wE: {value: lin(t.e || '#ffffff')}, wD: {value: lin(t.d || '#d0d0d8', .95)}, wSk: {value: skin}, wTi: {value: lin(t.t || t.d || '#8a2434')}, wSq: {value: lin(t.sq || '#ffffff')}};
    if (t.noHood && m.geometry.index) m.geometry = noHood(m.geometry); mat.color.setRGB(1, 1, 1); mat.extensions = {derivatives: true}; mat.side = T3.DoubleSide;
    mat.onBeforeCompile = function(s){ for (var k in U) s.uniforms[k] = U[k]; s.vertexShader = VS + '\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=position;wearShape(transformed);'); s.fragmentShader = FS + '\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\nvec3 wGl=vec3(0.);wearPaint(diffuseColor,wGl);totalEmissiveRadiance+=wGl;'); };
    mat.customProgramCacheKey = function(){ return 'wear1'; }; mat.needsUpdate = true; }
  // 옷에 가린 살은 그리지 않는다(옷을 몸에 붙게 줄여도 살이 뚫고 나오지 않게)
  //   소매가 짧으면 소매 끝까지만, 옷이 짧으면 옷 끝까지만 숨긴다. 소매 끝은 옷의 모양에서 잰다
  function sleeve(c){ var r = 0; c.root.traverse(function(m){ if (!m.isMesh || !/Tops/.test(m.material.name)) return; var g = m.geometry; if (g.userData.sl == null) { var P = g.attributes.position, x = 0; for (var i = 0; i < P.count; i++) x = Math.max(x, Math.abs(P.getX(i))); g.userData.sl = x; } r = Math.max(r, g.userData.sl); }); return r; }
  function hide(m, U0, t, end){ var mat = m.material, lo = t.cut ? t.cut + .02 : t.k === 2 ? .06 : -.2, to = Math.min(U0.w - .045, end - .03); mat.onBeforeCompile = function(s){ s.uniforms.wB = {value: U0}; s.vertexShader = 'varying vec3 vR;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=position;'); s.fragmentShader = 'varying vec3 vR;uniform vec4 wB;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{float ax=abs(vR.x);if(vR.y>wB.y+(' + lo.toFixed(3) + ')&&(vR.y<wB.x-.075||ax>wB.z-.015)&&ax<' + to.toFixed(3) + ')discard;}'); }; mat.customProgramCacheKey = function(){ return 'hide' + lo + '/' + to.toFixed(3); }; mat.needsUpdate = true; }
  // 바지를 한 빛깔로(어두운 바지를 흰색으로 물들이면 솔기가 검게 남아서)
  function flat(m, hex){ var mat = m.material, U = {value: lin(hex, .82)}; mat.color.setRGB(1, 1, 1); mat.onBeforeCompile = function(s){ s.uniforms.wA = U; s.fragmentShader = 'uniform vec3 wA;\n' + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{float l=dot(diffuseColor.rgb,vec3(.3,.59,.11));diffuseColor.rgb=wA*clamp(.86+l*2.2,.86,1.06);}'); }; mat.customProgramCacheKey = function(){ return 'flat1'; }; mat.needsUpdate = true; }
  // 머리 짧게: 앞머리는 이마 선 위로, 옆과 뒤는 귀 위로 눌러 올린다
  function crop(m, v){ var mat = m.material; mat.onBeforeCompile = function(s){ s.uniforms.wH = {value: v}; s.vertexShader = 'uniform vec4 wH;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{float yc=mix(wH.x,wH.y,smoothstep(-.07,.0,position.z));if(transformed.y<yc){float d=yc-transformed.y;transformed.y=yc-d*wH.z;transformed.xz*=1.-min(d,.12)*wH.w;}}'); }; mat.customProgramCacheKey = function(){ return 'crop1'; }; mat.needsUpdate = true; }
  // ── 얼굴 ────────────────────────────────────────
  function canvasOf(map){ var im = map.image, c = document.createElement('canvas'); c.width = im.width; c.height = im.height; var g = c.getContext('2d'); g.drawImage(im, 0, 0); return [c, g]; }
  function texOf(map, c){ var t = new T3.CanvasTexture(c); t.flipY = map.flipY; t.wrapS = map.wrapS; t.wrapT = map.wrapT; t.minFilter = map.minFilter; t.magFilter = map.magFilter; t.encoding = T3.sRGBEncoding; return t; }
  function keep(map, k, f){ var id = map.uuid + k; if (DONE[id]) return DONE[id]; try { return DONE[id] = f(); } catch (e) { return map; } }
  function facePaint(map, F){ return keep(map, 'f' + JSON.stringify(F), function(){ var q = canvasOf(map), g = q[1], s = q[0].width / 1024, both = function(f){ f(); g.save(); g.translate(1024, 0); g.scale(-1, 1); f(); g.restore(); }, blob = function(x, y, rx, ry, col){ g.save(); g.translate(x, y); g.scale(rx, ry); var gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, col); gr.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); };
      g.scale(s, s); g.lineCap = 'round';
      if (F.stub) blob(512, 800, 210, 125, 'rgba(72,84,100,' + F.stub + ')');
      if (F.cheek) both(function(){ blob(292, 668, 92, 62, 'rgba(255,112,100,' + F.cheek + ')'); });
      if (F.lines) { var a = F.lines; g.strokeStyle = 'rgba(128,66,50,' + (a * .55) + ')'; g.lineWidth = 7; both(function(){ g.beginPath(); g.moveTo(428, 668); g.quadraticCurveTo(388, 722, 404, 792); g.stroke(); });
        g.lineWidth = 4.5; g.strokeStyle = 'rgba(128,66,50,' + (a * .5) + ')'; both(function(){ [[198, 520], [192, 546], [200, 572]].forEach(function(p){ g.beginPath(); g.moveTo(232, 544); g.lineTo(p[0], p[1]); g.stroke(); }); g.beginPath(); g.moveTo(258, 604); g.quadraticCurveTo(310, 622, 364, 606); g.stroke(); });
        g.strokeStyle = 'rgba(128,66,50,' + (a * .32) + ')'; g.lineWidth = 5; [330, 368].forEach(function(y, i){ g.beginPath(); g.moveTo(340 + i * 20, y + 6); g.quadraticCurveTo(512, y - 12, 684 - i * 20, y + 6); g.stroke(); }); }
      if (F.must) { g.fillStyle = F.must; both(function(){ g.beginPath(); g.moveTo(516, 698); g.bezierCurveTo(470, 690, 420, 708, 388, 750); g.bezierCurveTo(430, 746, 480, 748, 516, 734); g.closePath(); g.fill(); }); g.strokeStyle = 'rgba(0,0,0,.14)'; g.lineWidth = 2; for (var i = 0; i < 9; i++) both(function(){ g.beginPath(); g.moveTo(500 - i * 11, 704 + i); g.lineTo(492 - i * 12, 738); g.stroke(); }); }
      return texOf(map, q[0]); }); }
  function browPaint(map, k){ return keep(map, 'b' + k, function(){ var im = map.image, c = document.createElement('canvas'), g; c.width = im.width; c.height = im.height; g = c.getContext('2d'); var y0 = im.height * .4, h = im.height * .3, yc = y0 + h * .55; g.drawImage(im, 0, 0); g.clearRect(0, y0, im.width, h); g.drawImage(im, 0, y0, im.width, h, 0, yc - h * .55 * k, im.width, h * k); return texOf(map, c); }); }
  // ── 소품 ────────────────────────────────────────
  function toon(hex, o){ var m = new T3.MeshToonMaterial(Object.assign({color: lin(hex, .8), gradientMap: ramp, side: T3.DoubleSide}, o || {})); return m; }
  function faceInfo(A){ if (A.fi) return A.fi; var b = new T3.Box3(), geos = []; A.g.scene.traverse(function(o){ if (o.isMesh && /Face_00_SKIN/.test(o.material.name)) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox); geos.push(o.geometry); } });
    var front = function(x, y, r){ var z = 9; geos.forEach(function(g){ var P = g.attributes.position; for (var i = 0; i < P.count; i++) if (Math.abs(P.getX(i) - x) < r && Math.abs(P.getY(i) - y) < r) z = Math.min(z, P.getZ(i)); }); return z > 8 ? b.min.z : z; }; return A.fi = {b: b, front: front}; }
  function lathe(pts, seg){ return new T3.LatheGeometry(pts.map(function(p){ return new T3.Vector2(p[0], p[1]); }), seg || 40); }
  var MAKE = {
    fedora: function(I, hr){ var b = I.b, R = (b.max.x - b.min.x) / 2 * 1.02, g = new T3.Group(), felt = toon('#3a3431'), cr = new T3.Mesh(lathe([[R * 1.66, .012], [R * 1.63, .02], [R * 1.3, .004], [R * 1.03, 0], [R * 1.02, .002], [R * 1.0, .07], [R * .95, .125], [R * .84, .152], [R * .55, .15], [R * .3, .138], [0, .132]]), felt), band = new T3.Mesh(new T3.CylinderGeometry(R * 1.025, R * 1.04, .032, 40, 1, true), toon('#8a2434')); band.position.y = .018; g.add(cr, band); g.scale.set(1, 1, 1.14); g.position.set(0, b.max.y - .1 - hr.y, (b.min.z + b.max.z) / 2 + .045 - hr.z); g.rotation.set(.09, 0, .05); return g; },
    bucket: function(I, hr){ var b = I.b, R = (b.max.x - b.min.x) / 2 * 1.03, g = new T3.Group(), cr = new T3.Mesh(lathe([[R * 1.6, -.03], [R * 1.58, -.022], [R * 1.04, .0], [R * 1.02, .01], [R * 1.0, .085], [R * .9, .128], [R * .6, .146], [0, .15]]), toon('#6f7d52')), band = new T3.Mesh(new T3.CylinderGeometry(R * 1.025, R * 1.045, .02, 40, 1, true), toon('#3c4630')); band.position.y = .014; g.add(cr, band); g.scale.set(1, 1, 1.14); g.position.set(0, b.max.y - .095 - hr.y, (b.min.z + b.max.z) / 2 + .045 - hr.z); g.rotation.set(.06, 0, 0); return g; },
    visor: function(I, hr){ var b = I.b, R = (b.max.x - b.min.x) / 2 * 1.04, g = new T3.Group(), col = toon('#ff6fa0'), band = new T3.Mesh(new T3.CylinderGeometry(R, R, .035, 40, 1, true), col), br = new T3.Mesh(new T3.CylinderGeometry(R * 1.5, R * 1.5, .006, 40, 1, false, Math.PI * .5, Math.PI), col); br.position.set(0, .012, -R * .5); br.rotation.x = -.3; g.add(band, br); g.scale.set(1, 1, 1.12); g.position.set(0, b.max.y - .05 - hr.y, (b.min.z + b.max.z) / 2 + .045 - hr.z); return g; },
    glasses: function(I, hr, eye){ var g = new T3.Group(), gold = toon('#d9b25a'), r = .037, z = I.front(eye.x, eye.y, .03) + .004, ring = new T3.TorusGeometry(r, .0034, 8, 32); [-1, 1].forEach(function(s){ var m = new T3.Mesh(ring, gold); m.position.set(s * eye.x, eye.y + .01, z); g.add(m); var w = (I.b.max.x - I.b.min.x) / 2 * .97, t = new T3.Mesh(new T3.BoxGeometry(.004, .004, .1), gold); t.position.set(s * (eye.x + r + (w - eye.x - r) * .6), eye.y + .012, z + .05); t.rotation.y = -s * .22; g.add(t); }); var br = new T3.Mesh(new T3.BoxGeometry(Math.max(.01, eye.x * 2 - r * 2), .004, .004), gold); br.position.set(0, eye.y + .018, z); g.add(br); g.position.sub(hr); return g; },
    headset: function(I, hr, eye){ var b = I.b, w = (b.max.x - b.min.x) / 2, my = b.min.y + (b.max.y - b.min.y) * .2, zf = I.front(.03, my, .03), pts = [new T3.Vector3(-w * .93, eye.y - .02, .0), new T3.Vector3(-w * .9, my + .02, zf * .45), new T3.Vector3(-w * .5, my - .004, zf - .006), new T3.Vector3(-.03, my - .002, zf - .016)], g = new T3.Group(), dark = toon('#1c1c22'); g.add(new T3.Mesh(new T3.TubeGeometry(new T3.CatmullRomCurve3(pts), 20, .0032, 6), dark)); var ball = new T3.Mesh(new T3.SphereGeometry(.0125, 12, 10), dark); ball.position.copy(pts[3]); g.add(ball); g.position.sub(hr); return g; },
    pack: function(I, hr, eye, A){ var g = new T3.Group(), a = toon('#2f6f4f'), bx = new T3.Mesh(new T3.SphereGeometry(1, 20, 14), a), pk = new T3.Mesh(new T3.SphereGeometry(1, 16, 10), toon('#244f3a')); bx.scale.set(.13, .17, .075); pk.scale.set(.09, .07, .04); pk.position.set(0, -.07, .06); g.add(bx, pk); g.userData.bone = 'upperChest'; g.userData.at = [0, -.06, .15]; return g; }
  };
  // ── 입히기 ──────────────────────────────────────
  function specOf(kind, look){ return SPEC[look && look.w] || SPEC['@' + CAST[kind][1]] || null; }
  function on(A, c, kind, look, o){ var sp = specOf(kind, look); if (!sp) return null; var H = A.x.hum, props = [], skin = lin('#f1cdb6', .7);
    if (sp.build) shape(A, c, sp.build);
    var tone = sp.face && sp.face.tone ? new T3.Color(sp.face.tone).convertSRGBToLinear() : null, neck = restAt(A, H.neck), hips = restAt(A, H.hips), ua = restAt(A, H.rightUpperArm != null ? H.rightUpperArm : H.leftUpperArm), hd = restAt(A, H.rightHand != null ? H.rightHand : H.leftHand), U0 = new T3.Vector4(neck.y, hips.y, Math.abs(ua.x), Math.abs(hd.x));
    c.root.traverse(function(m){ if (!m.isMesh) return; var n = m.material.name; if (tone && /_SKIN/.test(n)) m.material.color.multiply(tone); if (/Face_00_SKIN/.test(n) && sp.face && m.material.map && (sp.face.lines || sp.face.must || sp.face.cheek || sp.face.stub)) m.material.map = facePaint(m.material.map, sp.face); if (/FaceBrow/.test(n) && sp.face && sp.face.brow && m.material.map) m.material.map = browPaint(m.material.map, sp.face.brow); });
    if (tone) skin.multiply(tone);
    var end9 = sp.top ? sleeve(c) : 0; if (sp.top) c.root.traverse(function(m){ if (!m.isMesh) return; if (/Tops/.test(m.material.name)) tailor(m, sp.top, U0, skin); else if (/Body_00_SKIN/.test(m.material.name) && (sp.top.k !== 5 || sp.top.noHood)) hide(m, U0, sp.top, end9); });
    if (sp.bot) c.root.traverse(function(m){ if (m.isMesh && /Bottoms/.test(m.material.name)) flat(m, sp.bot); });
    if (sp.hair) { var fb = faceInfo(A).b, hv = new T3.Vector4(fb.max.y - sp.hair[0], fb.min.y + (fb.max.y - fb.min.y) * sp.hair[1], sp.hair[2], sp.hair[3] || 0); c.root.traverse(function(m){ if (m.isMesh && /HAIR/.test(m.material.name)) crop(m, hv); }); }
    if (sp.props && sp.props.length) { var I = faceInfo(A), hr = restAt(A, H.head), ey = H.leftEye != null ? restAt(A, H.leftEye) : new T3.Vector3(.04, (I.b.min.y + I.b.max.y) / 2, 0), eye = {x: Math.abs(ey.x), y: ey.y}; sp.props.forEach(function(n){ if (!MAKE[n]) return; var g = MAKE[n](I, hr, eye, A), bn = g.userData.bone || 'head', bone = c.by[H[bn] != null ? H[bn] : H.chest]; if (!bone) return; if (g.userData.at) { g.position.fromArray(g.userData.at); } g.traverse(function(x){ if (x.isMesh) { x.castShadow = !o.noShade; x.frustumCulled = false; } }); bone.add(g); props.push(g); }); }
    return {props: props, fx: function(){ if (!CALM) TIME.value = performance.now() / 1000 % 3600; }}; }
  // ── 새 캐릭터 ───────────────────────────────────
  //   [이름, 파일, 0, 동그라미 색, 꾸밈]
  var NEW = {noir: [VW('who_noir'), '#17151c', {base: 'hood', style: 'street', hair: '#17141a', bot: '#1d1b22', shoe: '#1d1b22', w: 'noir'}], ivory: [VW('who_white'), '#f4f0e8', {base: 'hood', style: 'hood', hair: '#c9a27c', shoe: '#ffffff', w: 'ivory'}],
    prince: [VW('who_prince'), '#1f3a86', {base: 'hood', style: 'street', hair: '#d9b77e', bot: '#f1ede4', shoe: '#ffffff', w: 'prince'}], silver: [VW('who_silver'), '#aab4c8', {base: 'hood', style: 'hood', hair: '#c9d2e2', bot: '#1d1b22', shoe: '#1d1b22', w: 'silver'}],
    crimson: [VW('who_crimson'), '#a3142c', {base: 'hood', style: 'hood', hair: '#8a1c2c', bot: '#1d1b22', shoe: '#1d1b22', w: 'crimson'}], snow: [VW('who_snow'), '#eef0f6', {base: 'hood', style: 'hood', hair: '#5a4334', bot: '#eef0f6', shoe: '#ffffff', w: 'snow'}],
    starlet: [VW('who_star'), '#f7a8c8', {base: 'cloud', style: 'cherry', hair: '#f2b3c6', shoe: '#ffffff', w: 'starlet'}], onyx: [VW('who_onyx'), '#1a1820', {base: 'sky', style: 'coco', hair: '#1c1a20', shoe: '#1d1b22', w: 'onyx'}],
    lilac: [VW('who_lilac'), '#b9a5f0', {base: 'cherry', style: 'sky', hair: '#cbb8f2', shoe: '#ffffff', w: 'lilac'}], ember: [VW('who_amber'), '#e23b3b', {base: 'cherry', style: 'coco', hair: '#3a2320', shoe: '#1d1b22', w: 'ember'}],
    trot: [VW('who_trot'), '#c2183c', {base: 'hood', style: 'hood', hair: '#17141a', bot: '#1d1b22', shoe: '#ffffff', w: 'trot'}], gent: [VW('who_gent'), '#5b4636', {base: 'hood', style: 'hood', hair: '#b9b6b2', bot: '#4a3d34', shoe: '#6e4a36', w: 'gent'}], hiker: [VW('who_hiker'), '#e2502a', {base: 'hood', style: 'hood', hair: '#33302e', bot: '#2a2c33', shoe: '#6e4a36', w: 'hiker'}]};
  Object.keys(NEW).forEach(function(k){ var q = NEW[k]; CAST[k] = [q[0], CAST[q[2].base][1], 0, q[1], q[2]]; });
  window.Wear = {on: on, SPEC: SPEC, NEW: NEW};
})();
