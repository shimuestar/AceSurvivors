//! Ace Survivors 그리기 연결 모듈 (WebAssembly).
//!
//! 게임 규칙은 JavaScript 에 있고, 여기서는 Susuki 엔진으로 화면만 그립니다.
//! JavaScript 는 매 프레임 `frame(buf)` 에 숫자 배열 하나를 넘깁니다 (배열 구성은 sk/web/sk-render.js 와 아래 `frame` 참고).

use std::cell::RefCell;
use std::path::Path;
use susuki::app;
use susuki::assets::{self, Assets};
use susuki::effects::Effects;
use susuki::render::{self, Instance, Renderer, SpriteInstance, SPRITE_ADDITIVE, SPRITE_BLOB, SPRITE_GLOW};
use susuki::scene::{Camera, Light, Motion, Object, Options, Scene, Sky};
use wasm_bindgen::prelude::*;

struct State {
    assets: Assets,
    scene: Scene,
    renderer: Renderer,
    surface: wgpu::Surface<'static>,
    config: wgpu::SurfaceConfiguration,
    instances: Vec<Instance>,
    solid: Vec<SpriteInstance>,
    effects: Vec<SpriteInstance>,
    seen: [u32; 4],
}

thread_local! {
    static STATE: RefCell<Option<State>> = const { RefCell::new(None) };
}

fn err(e: impl std::fmt::Display) -> JsValue {
    JsValue::from_str(&e.to_string())
}

/// 엔진을 켭니다. `pack` 은 에셋 묶음(objects.json, 시트, sprites), `lighting` 은 바닥을 그리는 WGSL 입니다.
#[wasm_bindgen]
pub async fn init(canvas: web_sys::HtmlCanvasElement, pack: Vec<u8>, lighting: String) -> Result<(), JsValue> {
    console_error_panic_hook::set_once();
    susuki::files::mount(&pack).map_err(err)?;
    let assets = assets::load(Path::new("assets"), None).map_err(err)?;
    let (w, h) = (canvas.width().max(16), canvas.height().max(16));
    let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle());
    let surface = instance.create_surface(wgpu::SurfaceTarget::Canvas(canvas)).map_err(err)?;
    let (adapter, device, queue) = render::open_gpu(&instance, Some(&surface)).await.map_err(err)?;
    let mut config = surface.get_default_config(&adapter, w, h).ok_or_else(|| err("이 그래픽 장치로는 화면을 만들 수 없습니다"))?;
    config.format = surface.get_capabilities(&adapter).formats.into_iter().find(|f| f.remove_srgb_suffix() == *f).unwrap_or(config.format);
    config.present_mode = wgpu::PresentMode::AutoVsync;
    surface.configure(&device, &config);
    let renderer = Renderer::with_lighting(&adapter, device, queue, &assets, Some(config.format), (w, h), &lighting).map_err(err)?;
    let scene = Scene::new(Vec::new(), [1.0, 1.0], None, Effects::new(&assets.sprites));
    STATE.with(|s| {
        *s.borrow_mut() = Some(State { assets, scene, renderer, surface, config, instances: Vec::new(), solid: Vec::new(), effects: Vec::new(), seen: [0; 4] });
    });
    Ok(())
}

/// 저해상도 그림 크기(= 캔버스 크기)를 바꿉니다.
#[wasm_bindgen]
pub fn resize(w: u32, h: u32) {
    STATE.with(|s| {
        if let Some(st) = s.borrow_mut().as_mut() {
            let (w, h) = (w.clamp(16, st.renderer.max_size), h.clamp(16, st.renderer.max_size));
            st.config.width = w;
            st.config.height = h;
            st.surface.configure(&st.renderer.device, &st.config);
            st.renderer.resize((w, h));
        }
    });
}

/// 이름으로 스택 오브젝트 번호를 찾습니다 (없으면 -1).
#[wasm_bindgen]
pub fn object_id(id: &str) -> i32 {
    STATE.with(|s| s.borrow().as_ref().and_then(|st| st.assets.def(id)).map_or(-1, |n| n as i32))
}

/// 스택 오브젝트의 정보: [폭, 깊이, 단면 수, 색 변형 수, 꼭대기 단면].
#[wasm_bindgen]
pub fn object_info(n: usize) -> Vec<f32> {
    STATE.with(|s| {
        s.borrow().as_ref().and_then(|st| st.assets.defs.get(n)).map_or(Vec::new(), |d| vec![d.w as f32, d.h as f32, d.count as f32, d.paints.len() as f32, d.top as f32])
    })
}

/// 이름으로 납작 스프라이트 시트 번호를 찾습니다 (없으면 -1).
#[wasm_bindgen]
pub fn sheet_id(id: &str) -> i32 {
    STATE.with(|s| s.borrow().as_ref().and_then(|st| st.assets.sprites.sheet(id)).map_or(-1, |n| n as i32))
}

/// 시트 안의 애니메이션 번호 (없으면 -1).
#[wasm_bindgen]
pub fn anim_id(sheet: usize, name: &str) -> i32 {
    STATE.with(|s| s.borrow().as_ref().and_then(|st| st.assets.sprites.sheets.get(sheet)).and_then(|sh| sh.anim(name)).map_or(-1, |n| n as i32))
}

/// 지난 프레임에 그린 것: [오브젝트, 단면, 스프라이트, 이펙트].
#[wasm_bindgen]
pub fn seen() -> Vec<u32> {
    STATE.with(|s| s.borrow().as_ref().map_or(Vec::new(), |st| st.seen.to_vec()))
}

const HEAD: usize = 48;
const OBJ: usize = 10;
const SPR: usize = 16;
const LIT: usize = 7;
/// 추가 칸: 앞 64칸은 g.pushers, 그다음은 g.blink 의 남는 자리(앞 두 칸은 폭탄의 깜빡이는 등이 씀)
const EXTRA: usize = 64 + 126 * 4;

/// 한 프레임을 그립니다.
///
/// buf 머리 (HEAD 칸):
///   0 카메라 x, 1 카메라 y, 2 눌림(squash), 3 단면 간격, 4 흔들림 x, 5 흔들림 y, 6 시간(초), 7 오브젝트 수, 8 스프라이트 수, 9 빛 수,
///   10 월드 폭, 11 월드 높이, 12 외곽선(0/1), 13 조명(0/1), 14..16 색 보정 곱(rgb), 17..19 색 보정 더하기, 20 어둠(0..1; 음수면 보정 없음),
///   21 비, 22 안개, 23 추가 칸 수 E (최대 568), 24..31 바닥 셰이더용 8칸 (ground, ground2), 32..35 water 4칸, 36..47 예비
/// 이어서 오브젝트 OBJ 칸씩: 종류, 색 변형, x, y, 방향, 고도, 번쩍임, 배율, 시간 어긋남, 흔들림(-1 이면 기본)
/// 이어서 스프라이트 SPR 칸씩: 시트, 애니, x, y, 고도, 방향, 시간, 번쩍임, 배율, 화면 회전, r, g, b, a,
///   층(0 단단함: 조명·외곽선·그림자 / 1 겹쳐 그림 / 2 더해 그림 / 3 더해 그리고 빛남 / 4 겹쳐 그리고 빛남), 깊이 여유(px)
/// 이어서 빛 LIT 칸씩: x, y, 반경, 세기, r, g, b
/// 이어서 추가 E 칸: 바닥 셰이더가 g.pushers 자리(16 x 4)로 받는 값 (싱크홀 등). 64칸을 넘는 값은 g.blink 의 셋째 칸부터 (잠행충의 길과 구덩이)
#[wasm_bindgen]
pub fn frame(buf: &[f32]) -> Result<(), JsValue> {
    STATE.with(|s| {
        let mut guard = s.borrow_mut();
        let Some(st) = guard.as_mut() else { return Err(err("엔진이 아직 켜지지 않았습니다")) };
        if buf.len() < HEAD {
            return Err(err("프레임 배열이 너무 짧습니다"));
        }
        let (no, ns, nl, ne) = (buf[7] as usize, buf[8] as usize, buf[9] as usize, (buf[23] as usize).min(EXTRA));
        if buf.len() < HEAD + no * OBJ + ns * SPR + nl * LIT + ne {
            return Err(err("프레임 배열의 길이가 머리와 맞지 않습니다"));
        }
        let (w, h) = st.renderer.size();
        let cam = Camera { center: [buf[0], buf[1]], angle: 0.0, view: [w as f32, h as f32], squash: buf[2], shake: [buf[4], buf[5]] };
        let opts = Options { spacing: buf[3], top_first: true };
        let scene = &mut st.scene;
        scene.time = buf[6];
        scene.world = [buf[10], buf[11]];
        scene.grade = if buf[20] >= 0.0 { Some(Sky { mul: [buf[14], buf[15], buf[16]], add: [buf[17], buf[18], buf[19]], dark: buf[20] }) } else { None };
        scene.weather.rain = buf[21];
        scene.weather.fog = buf[22];

        let defs = st.assets.defs.len();
        scene.objects.clear();
        let mut at = HEAD;
        for _ in 0..no {
            let r = &buf[at..at + OBJ];
            at += OBJ;
            let def = r[0] as usize;
            if def >= defs {
                continue;
            }
            let paint = (r[1] as usize).min(st.assets.defs[def].paints.len() - 1);
            scene.objects.push(Object {
                def,
                paint,
                pos: [r[2], r[3]],
                turn: r[4],
                alt: r[5].max(0.0),
                flash: r[6],
                scale: if r[7] > 0.0 { r[7] } else { 1.0 },
                phase: r[8],
                sway: if r[9] >= 0.0 { Some(r[9]) } else { None },
                motion: Motion::Free,
                solid: None,
            });
        }
        // 납작 스프라이트: 엔진의 Scene::emit_sprites 와 같은 방식으로 인스턴스를 만들되, 층을 게임이 정합니다.
        let sheets = &st.assets.sprites.sheets;
        st.solid.clear();
        st.effects.clear();
        let round = |v: f32| (v + 0.5).floor();
        for _ in 0..ns {
            let r = &buf[at..at + SPR];
            at += SPR;
            let Some(sheet) = sheets.get(r[0] as usize) else { continue };
            let anim = r[1] as usize;
            if anim >= sheet.anims.len() {
                continue;
            }
            let b = |v: f32| v.clamp(0.0, 255.0) as u8;
            let (layer, alt) = (r[14] as i32, round(r[4].max(0.0)));
            let flags = match layer {
                2 => SPRITE_ADDITIVE,
                3 => SPRITE_ADDITIVE | SPRITE_GLOW,
                4 => SPRITE_GLOW,
                _ => 0,
            };
            let cell = SpriteInstance {
                anchor: [r[2], r[3]],
                lss: [alt, r[8], r[9], r[15]],
                rect: sheet.cell(anim, sheet.dir(anim, r[5]), sheet.frame_at(anim, r[6])),
                misc: [sheet.pivot[0] as i16, sheet.pivot[1] as i16, (sheet.height + alt + 1.0) as i16, flags],
                tint: [b(r[10]), b(r[11]), b(r[12]), b(r[13])],
                extra: [(r[7].clamp(0.0, 1.0) * 255.0 + 0.5) as u8, 0, 0, 0],
            };
            if layer != 0 {
                st.effects.push(cell);
                continue;
            }
            st.solid.push(SpriteInstance { tint: [cell.tint[0], cell.tint[1], cell.tint[2], 255], ..cell });
            if sheet.shadow > 0.0 {
                let rx = (sheet.shadow * r[8] * (1.0 - alt / 200.0).max(0.5)).max(1.0);
                st.solid.push(SpriteInstance {
                    anchor: [r[2], r[3]],
                    lss: [4.0 + round(alt * 0.3), 1.0, 0.0, 0.0],
                    rect: [0; 4],
                    misc: [round(rx) as i16, round(rx * cam.squash * 0.8).max(1.0) as i16, 0, SPRITE_BLOB],
                    tint: [0, 0, 0, 255],
                    extra: [0; 4],
                });
            }
        }
        scene.lights.clear();
        for _ in 0..nl {
            let r = &buf[at..at + LIT];
            at += LIT;
            scene.lights.push(Light { pos: [r[0], r[1]], radius: r[2], strength: r[3], colour: [r[4], r[5], r[6]] });
        }

        let objects = scene.emit(&st.assets, &cam, &opts, &mut st.instances);
        st.seen = [objects as u32, st.instances.len() as u32, st.solid.len() as u32, st.effects.len() as u32];

        let mut g = app::globals(&st.assets, scene, &cam, buf[13] > 0.5, buf[12] > 0.5);
        g.ground.copy_from_slice(&buf[24..28]);
        g.ground2.copy_from_slice(&buf[28..32]);
        g.water.copy_from_slice(&buf[32..36]);
        // 엔진에서 풀을 밀어내는 데 쓰는 자리(pushers)를 바닥 셰이더용 값으로 씁니다: 이 게임에는 밟히는 풀이 없습니다.
        for (n, v) in buf[at..at + ne].iter().enumerate() {
            if n < 64 {
                g.pushers[n / 4][n % 4] = *v;
            } else {
                g.blink[2 + (n - 64) / 4][n % 4] = *v;
            }
        }
        g.wind2[2] = 0.0;

        let target = match st.surface.get_current_texture() {
            wgpu::CurrentSurfaceTexture::Success(t) | wgpu::CurrentSurfaceTexture::Suboptimal(t) => t,
            _ => {
                st.surface.configure(&st.renderer.device, &st.config);
                return Ok(());
            }
        };
        let view = target.texture.create_view(&Default::default());
        st.renderer.draw(&g, &st.instances, &st.solid, &st.effects, Some((&view, false)));
        st.renderer.queue.present(target);
        Ok(())
    })
}
