# 따라 하기(/v51/dance/) 가 담은 것과 사용 조건 (#3376)

디자인 11판의 따라 하기를 우리 코드로 옮긴 쪽이다. 5.1 의 문서와 따로 열리고, 여기 파일은 이 쪽을 열 때만 받는다.

## 바깥에서 가져온 코드

- `three-min.js` — Three.js r128 의 공식 배포본 `build/three.min.js` 를 **고치지 않고** 담았다(603,445바이트, SHA-256 `9274bbcec8d96168626c732b5d31c775aa8cfb7eaa0599bec0c175908a2c1ce2`).
  - 출처: npm `three@0.128.0`(tarball `three-0.128.0.tgz` SHA-256 `df6a5d06dcd9a361831669f1b6dd081b2a43f9933d7b16de532417cc8d7c6153`) 안의 파일과 바이트까지 같다.
  - 라이선스: MIT. 전문은 배포본에 든 그대로 `LICENSE-three.txt`.

- `gltf.js` — Three.js r128 의 공식 `examples/js/loaders/GLTFLoader.js` 를 **고치지 않고** 담았다(npm `three@0.128.0`, SHA-256 `5c15967ba830918a9caea6338712c994c354bccd4edc4569bde411c3ec06a3e6`). 라이선스: MIT, 위와 같다.

## 사람 모양 캐릭터 (`a-*.data` 열 개)

VRM 견본을 웹에서 가볍게 읽히도록 줄이고 고친 glTF 바이너리다. 바탕 파일은 모두 [madjin/vrm-samples](https://github.com/madjin/vrm-samples) 에 있는 것이고, 어느 것에서 왔는지는 바탕 파일의 뼈 번호와 견주어 확인했다.

| 파일 | 바탕 | 조건 |
| --- | --- | --- |
| `a-sky.data` · `a-cherry.data` | Sendagaya Shino | CC0 |
| `a-cloud.data` | Sendagaya Shibu | CC0 |
| `a-neon.data` | Vita | CC0 |
| `a-hood.data` | HairSample Male | CC0 |
| `a-cardi.data` · `a-coco.data` · `a-ruby.data` | VRoid AvatarSample A | VRoid 견본 조건(아래) |
| `a-varsity.data` | VRoid AvatarSample B | VRoid 견본 조건(아래) |
| `a-street.data` | VRoid AvatarSample C | VRoid 견본 조건(아래) |

- **CC0**: 바탕 파일 안의 사용 조건(VRM meta)에 `licenseName: CC0` 로 적혀 있다. 표시 없이 고치고, 다시 나누고, 상업적으로 쓸 수 있다.
- **VRoid 견본(AvatarSample A · B · C)**: 저작권은 pixiv 에 있다. 누구나 쓰고, 고치고, 고친 것을 나누고, 상업적으로 쓸 수 있고, 이름을 적지 않아도 된다. **CC0 가 아니다**: CC0 라고 다시 적거나, 파일 자체를 돈을 받고 팔면 안 된다. 이 저장소의 다른 라이선스를 이 파일에 붙이지 않는다.
- 확인한 곳(2026-12-28)
  - 바탕 파일의 VRM meta: https://github.com/madjin/vrm-samples (`vroid/beta` · `vroid/stable`)
  - VRoid 도움말, 견본 모델의 사용 조건: https://vroid.pixiv.help/hc/en-us/articles/4402614652569 · https://vroid.pixiv.help/hc/en-us/articles/4402394424089
  - VRoid 도움말, CC0 견본: https://vroid.pixiv.help/hc/en-us/articles/360013482714-Sendagaya-Shino · https://vroid.pixiv.help/hc/en-us/articles/360014900113-Vita
  - VRoid Hub 의 견본 쪽: [A](https://hub.vroid.com/en/characters/2843975675147313744/models/5644550979324015604) · [B](https://hub.vroid.com/en/characters/7939147878897061040/models/2292219474373673889) · [C](https://hub.vroid.com/en/characters/1248981995540129234/models/8640547963669442173)
  - 도움말 쪽은 자동으로 여는 것이 막혀 있어(403), 검색에 나온 공식 글의 내용과 바탕 파일의 meta 로 확인했다.

큰 파일이라 무대에 서는 캐릭터의 것만 그때 받는다. 핑크 · 레몬은 후드의, 꾸미기는 고른 옷과 머리의 파일을 쓴다.

## 우리가 만든 것

- 코드로 빚는 캐릭터(`doll.js` · `glass.js` · `wear.js`): 레몬 친구 일곱, 빛 댄서, 투명이, 블랙 · 화이트, 무대의상, 아저씨 셋. 무대의상과 아저씨는 위의 사람 모양 위에 옷과 머리를 빚어 입힌다.
- 움직임(`flow.js` · `turn.js` · `calm.js` · `fingers.js`): 부드럽게 잇기, 도는 동작, 튀는 팔다리와 미끄러지는 발 바로잡기, 손가락.
- 무대 열다섯(`rooms.js`)과 그 사진(`room/`), 캐릭터의 얼굴과 옷 사진(`face/` · `body/`), 나이트클럽 · 성인나이트의 손님(`crowd/`): 모두 이 화면의 캐릭터와 무대를 찍은 그림이다. 실제 사람 · 상표 · 가게 이름은 없다.
- 노래(`song2-a` · `song2-b` · `song2-c` 콘서트장, `song2-n` 클럽 · 나이트클럽): 가락 · 화음 · 구호 · 짜임을 모두 새로 지어 프로그램으로 만들었다. 있는 노래를 가져오거나 따라 만들지 않았다. 쓴 소리는 아래 '소리의 바탕'.
- 성인나이트의 음악(`nightbeat.js`): 음원 파일이 아니라 브라우저가 그 자리에서 만드는 박자다. 노래 파일을 받지 못한 때에도 이 박자가 나온다.
- 객석 박수(`crowd-clap.data`): 프로그램으로 만든 소리다.
- 예시 춤(`sample.json`): 관절의 자리만 담은 숫자다. 영상 · 그림 · 소리 · 이름은 없다.

## 소리의 바탕

- 팬 환호(`crowd-bed.data` · `crowd-shout.data`): freesound 의 녹음 셋을 겹쳤다. 모두 CC0 이고, 어느 가수의 공연 소리가 아니다. https://freesound.org/s/184416/ (qubodup) · https://freesound.org/s/365132/ (SoundsExciting) · https://freesound.org/s/730908/ (SoundBiterSFX). 2026-12-28 에 세 쪽의 라이선스 표시를 확인했다.
- 노래의 북: Sonic Pi 의 소리 모음. CC0. https://github.com/sonic-pi-net/sonic-pi/blob/dev/etc/samples/README.md
- 노래의 악기: Fluid (R3) SoundFont. MIT. 전문은 `LICENSE-fluid.txt`(https://github.com/pianobooster/fluid-soundfont 의 COPYING 그대로). 소리 모음 파일은 담지 않았고, 그것으로 만든 노래만 담았다.

## 넣지 않은 것

- 자세를 찾는 모델과 배우기(링크 · 내 영상), 원본과 나란히, 내 춤, 공유. 단추도 화면에 두지 않는다.
