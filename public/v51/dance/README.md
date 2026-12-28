# 따라 하기(/v51/dance/) 가 담은 것과 사용 조건 (#3376)

디자인 11판의 따라 하기를 우리 코드로 옮긴 쪽이다. 5.1 의 문서와 따로 열리고, 여기 파일은 이 쪽을 열 때만 받는다.

## 바깥에서 가져온 코드

- `three-min.js` — Three.js r128 의 공식 배포본 `build/three.min.js` 를 **고치지 않고** 담았다(603,445바이트, SHA-256 `9274bbcec8d96168626c732b5d31c775aa8cfb7eaa0599bec0c175908a2c1ce2`).
  - 출처: npm `three@0.128.0`(tarball `three-0.128.0.tgz` SHA-256 `df6a5d06dcd9a361831669f1b6dd081b2a43f9933d7b16de532417cc8d7c6153`) 안의 파일과 바이트까지 같다.
  - 라이선스: MIT. 전문은 배포본에 든 그대로 `LICENSE-three.txt`.

- `gltf.js` — Three.js r128 의 공식 `examples/js/loaders/GLTFLoader.js` 를 **고치지 않고** 담았다(npm `three@0.128.0`, SHA-256 `5c15967ba830918a9caea6338712c994c354bccd4edc4569bde411c3ec06a3e6`). 라이선스: MIT, 위와 같다.

- `frames.js` — 영상 파일에서 장면을 꺼낸다. mp4 를 읽는 mp4box.js 2.6.0 에 장면을 차례로 건네는 우리 코드를 더해 한 파일로 묶은 것이다(SHA-256 `50b6d16899f22a65fb135f78cd3524dbab27de97091714b61d05ca7f9816b636`). mp4box.js 의 라이선스: BSD-3-Clause. 전문은 배포본에 든 그대로 `LICENSE-mp4box.txt`.

## 동작 읽기 파일 (`_pose1/`)

[+ 안무 담기]를 누른 뒤에만, 쓰는 것만 차례로 받는다(`eyes.js`). 모두 이 기기 안에서 돌고, 영상 · 장면 · 소리는 밖으로 보내지도 저장하지도 않는다. 얼굴을 알아보거나 누구인지 맞히는 모델은 없다.

| 파일 | 바이트 | 담은 모양 | 온 곳 |
| --- | ---: | --- | --- |
| `pose.js` | 47,089 | 그대로 | `@mediapipe/pose` 0.5.1675469404 · 같은 이름 |
| `pose_web.binarypb` | 1,007 | 그대로 | `@mediapipe/pose` 0.5.1675469404 · 같은 이름 |
| `pose_solution_packed_assets_loader.js` | 8,002 | 그대로 | `@mediapipe/pose` 0.5.1675469404 · 같은 이름 |
| `pose_solution_packed_assets.data` | 2,962,288 | 그대로 | `@mediapipe/pose` 0.5.1675469404 · 같은 이름 |
| `pose_solution_simd_wasm_bin.js` | 276,478 | 그대로 | `@mediapipe/pose` 0.5.1675469404 · 같은 이름 |
| `pose_solution_simd_wasm_bin.wasm` | 6,104,372 | 그대로 | `@mediapipe/pose` 0.5.1675469404 · 같은 이름 |
| `pose_landmark_lite.tflite` | 2,819,824 | 그대로 | `@mediapipe/pose` 0.5.1675469404 · 같은 이름 |
| `pose_landmark_full.tflite` | 6,440,512 | 그대로 | `@mediapipe/pose` 0.5.1675469404 · 같은 이름 |
| `pose_landmark_heavy.tflite` | 27,709,200 | 2조각 | `@mediapipe/pose` 0.5.1675469404 · 같은 이름 |
| `hands.js` | 45,581 | 그대로 | `@mediapipe/hands` 0.4.1675469240 · 같은 이름 |
| `hands.binarypb` | 550 | 그대로 | `@mediapipe/hands` 0.4.1675469240 · 같은 이름 |
| `hands_solution_packed_assets_loader.js` | 8,327 | 그대로 | `@mediapipe/hands` 0.4.1675469240 · 같은 이름 |
| `hands_solution_packed_assets.data` | 4,326,731 | 그대로 | `@mediapipe/hands` 0.4.1675469240 · 같은 이름 |
| `hands_solution_simd_wasm_bin.js` | 276,479 | 그대로 | `@mediapipe/hands` 0.4.1675469240 · 같은 이름 |
| `hands_solution_simd_wasm_bin.wasm` | 6,026,259 | 그대로 | `@mediapipe/hands` 0.4.1675469240 · 같은 이름 |
| `hand_landmark_full.tflite` | 5,478,688 | 그대로 | `@mediapipe/hands` 0.4.1675469240 · 같은 이름 |
| `ort.js` | 145,070 | 그대로 | `onnxruntime-web` 1.17.3 · `dist/ort.wasm.min.js` |
| `ort-wasm-simd.wasm` | 10,551,547 | 그대로 | `onnxruntime-web` 1.17.3 · 같은 이름 |
| `find.data` | 20,219,662 | 그대로 | YOLOX 0.1.1rc0 · `yolox_tiny.onnx` |
| `find-s.data` | 3,659,407 | 그대로 | YOLOX 0.1.1rc0 · `yolox_nano.onnx` |
| `ortg.js` | 333,594 | 그대로 | `onnxruntime-web` 1.20.1 · `dist/ort.webgpu.min.js` |
| `ortg-w.js` | 46,839 | 그대로 | `onnxruntime-web` 1.20.1 · `dist/ort-wasm-simd-threaded.jsep.mjs` |
| `ortg.wasm` | 21,663,894 | 그대로 | `onnxruntime-web` 1.20.1 · `dist/ort-wasm-simd-threaded.jsep.wasm` |
| `many.data` | 27,686,483 | 2조각 | BlazePose heavy 를 바꾼 것 · 32비트 |
| `many-h.data` | 27,713,243 | 2조각 | BlazePose heavy 를 바꾼 것 · 16비트(그래픽 장치가 받쳐 줄 때) |

모두 25개, 174,551,126바이트. 파일마다의 크기와 SHA-256 은 `_pose1/files.json` 에 있다.

- 배포본에서 꺼낸 것은 **고치지 않았다**(2026-12-28 에 npm 과 GitHub 의 공식 배포본과 바이트까지 견주었다). 이름만 짧게 바꾼 것은 표에 원래 이름을 적었다.
- `many.data` · `many-h.data` 는 **바꾼 것이다**: MediaPipe 의 BlazePose heavy 모델(`pose_landmark_heavy.tflite`)을 여러 사람을 한 번에 볼 수 있게 ONNX 로 옮겼고, `many-h.data` 는 거기서 숫자를 16비트로 줄였다. 디자인 담당이 만들었다.
- 화면 배포는 파일 하나가 25MiB 를 넘지 못해 큰 셋은 나눠 담는다. 받은 뒤 이어 붙이고 크기와 SHA-256 을 견준다. 나누기와 확인: `node tools/dance-pose-files.mjs <원본 폴더>` · `node tools/dance-pose-files.mjs --check`
- 폴더 이름이 `_` 로 시작해 오래 저장된다. 파일을 바꿀 때는 `_pose2` 처럼 새 폴더를 만든다.
- 넣지 않은 것: 빈 파일 `pose_solution_simd_wasm_bin.data`(부르지 않는다), SIMD 가 없는 옛 브라우저용 `pose_solution_wasm_bin.js` · `.wasm`(손과 사람 찾기는 SIMD 가 있어야 돌아 디자인에서도 짝이 없다).

| 도구 · 모델 | 라이선스 | 전문 | 출처 |
| --- | --- | --- | --- |
| MediaPipe Pose · Hands (Google) | Apache-2.0 | `LICENSE-mediapipe.txt` | https://github.com/google-ai-edge/mediapipe |
| YOLOX (Megvii) | Apache-2.0 | `LICENSE-yolox.txt` | https://github.com/Megvii-BaseDetection/YOLOX/releases/tag/0.1.1rc0 |
| ONNX Runtime Web (Microsoft) | MIT | `LICENSE-onnxruntime.txt` | https://github.com/microsoft/onnxruntime |
| mp4box.js (Telecom ParisTech) | BSD-3-Clause | `LICENSE-mp4box.txt` | https://github.com/gpac/mp4box.js |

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
- 배우기(`learn.js` · `solve.js` · `people.js` · `find.js` · `eyes.js`): 내 영상, 또는 유튜브 공식 재생기를 튼 이 탭을 사용자가 공유해 준 화면에서 관절의 자리를 읽어 무대의 움직임으로 푼다. 유튜브 영상은 내려받지 않는다. 배운 춤은 이 화면이 열려 있는 동안만 있다.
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

- 내 춤, 공유. 춤을 둘 표가 아직 없어 단추도 화면에 두지 않는다.
