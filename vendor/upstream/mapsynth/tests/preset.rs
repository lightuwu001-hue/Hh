//! Presets survive a round trip through their text form, and every shipped preset grows.
use mapsynth::{preset, presets};

#[test]
fn templates_round_trip() {
    for engine in ["bark", "rock", "ground", "masonry"] {
        for mut p in preset::templates(engine) {
            p.scan = "x".into();
            let a = p.to_text();
            let mut q = preset::Preset::from_text(&a).unwrap_or_else(|| panic!("parse {engine}/{}:\n{a}", p.name));
            assert_eq!(a, q.to_text(), "{engine}/{} changed in a round trip", p.name);
        }
    }
}

#[test]
fn presets_from_before_the_new_name_load() {
    let mut p = preset::templates("bark").remove(0);
    p.scan = "x".into();
    let new = p.to_text();
    let old = new.replacen("mapsynth 1", "matsynth 1", 1);
    assert_ne!(new, old);
    assert_eq!(preset::Preset::from_text(&old).expect("an old preset").to_text(), new);
    assert!(preset::Preset::from_text(&new.replacen("mapsynth 1", "other 1", 1)).is_none());
}

#[test]
fn shipped_presets_grow() {
    let shipped = presets::all();
    assert!(!shipped.is_empty(), "no presets were embedded");
    assert_eq!(shipped.len(), presets::names().count(), "every shipped preset parses");
    for p in shipped {
        let name = &p.name;
        let m = p.grow(64);
        assert!(m.size_m.is_finite() && m.size_m > 0.0, "{name} width");
        assert_eq!(m.albedo.len(), 64 * 64, "{name}");
        assert_eq!(m.rough.d.len(), m.albedo.len(), "{name}");
        assert_eq!(m.height.d.len(), m.albedo.len(), "{name}");
        assert!(m.albedo.iter().flatten().all(|v| (0.0..=1.0).contains(v)), "{name} albedo");
        for &r in &m.rough.d {
            assert!((0.0..=1.0).contains(&r), "{name} roughness {r}");
        }
        assert!(m.height.d.iter().all(|v| v.is_finite()), "{name} height");
    }
}
