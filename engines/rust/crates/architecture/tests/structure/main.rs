mod crates;
mod fake;
mod modules;
mod sources;
mod workspace;

use crates::{Violation, crate_violations};

#[test]
fn engine_sources_have_no_data_paths() {
    let root = workspace::root();
    let mut found = Vec::new();
    for file in sources::engine_files(&root).unwrap() {
        let name = file.strip_prefix(&root).unwrap().display().to_string();
        let source = std::fs::read_to_string(&file)
            .map_err(|error| format!("{name}: {error}"))
            .unwrap();
        for path in sources::data_paths(&source)
            .map_err(|error| format!("{name}: {error}"))
            .unwrap()
        {
            found.push(format!("{name}: {path}"));
        }
    }

    assert_eq!(found, Vec::<String>::new());
}

#[test]
fn engine_files_are_the_sources_and_build_scripts_of_every_crate() {
    let root = std::env::temp_dir().join(format!("matrix-architecture-{}", std::process::id()));
    if root.exists() {
        std::fs::remove_dir_all(&root).unwrap();
    }
    for file in [
        "crates/a/build.rs",
        "crates/a/src/lib.rs",
        "crates/a/src/cube/mod.rs",
        "crates/a/src/notes.md",
        "crates/a/tests/rules.rs",
        "crates/b/src/lib.rs",
    ] {
        let path = root.join(file);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, "").unwrap();
    }

    let files = sources::engine_files(&root).unwrap();
    std::fs::remove_dir_all(&root).unwrap();

    let relative: Vec<_> = files
        .iter()
        .map(|file| file.strip_prefix(&root).unwrap().to_owned())
        .collect();
    assert_eq!(
        relative,
        [
            "crates/a/build.rs",
            "crates/a/src/cube/mod.rs",
            "crates/a/src/lib.rs",
            "crates/b/src/lib.rs",
        ]
        .map(std::path::PathBuf::from)
    );
}

#[test]
fn a_string_with_a_data_path_is_a_violation() {
    let source = r#"
        // data/rules/isa.json in a comment is not a string
        fn paths() -> [&'static str; 4] {
            ["../../data/rules/isa.json", "data/taxonomy.json", "my-data/x", "metadata/kind"]
        }
    "#;

    assert_eq!(
        sources::data_paths(source).unwrap(),
        vec!["../../data/rules/isa.json", "data/taxonomy.json"]
    );
}

#[test]
fn a_data_directory_without_a_trailing_slash_is_a_violation() {
    let source = r#"
        fn roots() -> [&'static str; 5] {
            ["../../data", "./data", "data", "data-set", "my/database"]
        }
    "#;

    assert_eq!(
        sources::data_paths(source).unwrap(),
        vec!["../../data", "./data", "data"]
    );
}

#[test]
fn a_data_path_in_a_doc_comment_is_not_a_violation() {
    let source = r#"
        //! Reads files the caller loaded from data/rules/.
        /// Loads rules from ../data/rules/isa.json.
        #[doc = "../data/taxonomy.json"]
        pub fn load() {}

        macro_rules! documented {
            () => {
                /// Built from ../data/sources.json.
                pub fn sources() {}
            };
        }
    "#;

    assert_eq!(sources::data_paths(source).unwrap(), Vec::<String>::new());
}

#[test]
fn a_data_path_inside_a_macro_is_a_violation() {
    let source = r#"const TAXONOMY: &str = include_str!("../data/taxonomy.json");"#;

    assert_eq!(
        sources::data_paths(source).unwrap(),
        vec!["../data/taxonomy.json"]
    );
}

#[test]
fn the_workspace_follows_the_crate_table() {
    let metadata = workspace::metadata().unwrap();

    assert_eq!(crate_violations(&metadata), vec![]);
}

#[test]
fn a_crate_missing_from_the_table_is_a_violation() {
    let metadata = fake::workspace(&[("matrix-query", &[]), ("matrix-unknown", &[])]);

    assert_eq!(
        crate_violations(&metadata),
        vec![Violation::UnlistedCrate("matrix-unknown".to_owned())]
    );
}

#[test]
fn a_dependency_the_table_does_not_allow_is_a_violation() {
    let metadata = fake::workspace(&[
        ("matrix-query", &["matrix-view"]),
        ("matrix-view", &["matrix-query"]),
    ]);

    assert_eq!(
        crate_violations(&metadata),
        vec![Violation::ForbiddenDependency {
            from: "matrix-query".to_owned(),
            to: "matrix-view".to_owned(),
        }]
    );
}

#[test]
fn a_local_package_outside_the_rust_workspace_is_a_violation() {
    let mut metadata = fake::workspace(&[("matrix-query", &["matrix-typescript"])]);
    metadata.packages.push(fake::local_package(
        "matrix-typescript",
        "/engines/typescript/Cargo.toml",
    ));

    assert_eq!(
        crate_violations(&metadata),
        vec![Violation::OutsideWorkspace {
            package: "matrix-typescript".to_owned(),
            manifest_path: "/engines/typescript/Cargo.toml".to_owned(),
        }]
    );
}

#[test]
fn a_browser_crate_reached_only_through_a_dev_dependency_is_not_a_violation() {
    let metadata = fake::graph(
        &[("matrix-query", &["dev:chrono"])],
        &[
            ("chrono", &["js-sys"]),
            ("js-sys", &["wasm-bindgen"]),
            ("wasm-bindgen", &[]),
        ],
    );

    assert_eq!(crate_violations(&metadata), vec![]);
}

#[test]
fn a_local_package_that_climbs_out_of_the_workspace_with_dot_dot_is_a_violation() {
    let mut metadata = fake::workspace(&[("matrix-query", &["matrix-typescript"])]);
    metadata.packages.push(fake::local_package(
        "matrix-typescript",
        "/engines/rust/../typescript/Cargo.toml",
    ));

    assert_eq!(
        crate_violations(&metadata),
        vec![Violation::OutsideWorkspace {
            package: "matrix-typescript".to_owned(),
            manifest_path: "/engines/rust/../typescript/Cargo.toml".to_owned(),
        }]
    );
}

#[test]
fn a_browser_crate_reached_only_through_a_build_dependency_is_not_a_violation() {
    let metadata = fake::graph(
        &[("matrix-query", &["build:codegen"])],
        &[("codegen", &["wasm-bindgen"]), ("wasm-bindgen", &[])],
    );

    assert_eq!(crate_violations(&metadata), vec![]);
}

#[test]
fn a_crate_that_must_not_know_the_browser_reaching_a_browser_crate_is_a_violation() {
    let metadata = fake::graph(
        &[
            ("matrix-query", &["serde-wasm-bindgen"]),
            ("matrix-view", &["matrix-query"]),
            ("matrix-engine", &["matrix-view"]),
            ("matrix-render", &["matrix-engine", "web-sys"]),
        ],
        &[
            ("serde-wasm-bindgen", &["wasm-bindgen"]),
            ("wasm-bindgen", &[]),
            ("web-sys", &["js-sys"]),
            ("js-sys", &["wasm-bindgen"]),
        ],
    );

    assert_eq!(
        crate_violations(&metadata),
        vec![
            Violation::BrowserDependency {
                krate: "matrix-query".to_owned(),
                browser: "wasm-bindgen".to_owned(),
            },
            Violation::BrowserDependency {
                krate: "matrix-view".to_owned(),
                browser: "wasm-bindgen".to_owned(),
            },
            Violation::BrowserDependency {
                krate: "matrix-engine".to_owned(),
                browser: "wasm-bindgen".to_owned(),
            },
        ]
    );
}

#[test]
fn the_compute_modules_of_the_renderer_do_not_reach_the_browser() {
    let root = workspace::root();

    assert_eq!(
        modules::render_violations(&root).unwrap(),
        Vec::<String>::new()
    );
}

#[test]
fn a_browser_crate_or_browser_module_in_a_source_is_a_reach() {
    let source = r#"
        use web_sys::WebGl2RenderingContext;
        use crate::{gl, palette};
        use matrix_view::Tone;
        fn draw() {
            let _ = wasm_bindgen::JsValue::NULL;
            js_sys::Array::new();
            crate::scene::attach();
            super::text::measure();
            palette::color(Tone::Value);
        }
    "#;

    assert_eq!(
        modules::browser_reaches(source, &["palette"]).unwrap(),
        vec![
            "web_sys",
            "crate::gl",
            "wasm_bindgen",
            "js_sys",
            "crate::scene",
            "super::text",
        ]
    );
}

#[test]
fn a_source_of_only_computation_reaches_nothing() {
    let source = r#"
        use matrix_view::{CELL, Look};
        // web_sys in a comment is not a reach.
        fn at(look: Look) -> i32 { let gl = CELL; gl }
    "#;

    assert_eq!(
        modules::browser_reaches(source, &["palette"]).unwrap(),
        Vec::<String>::new()
    );
}

#[test]
fn every_rust_file_of_a_compute_module_is_checked_and_nothing_else() {
    let root = std::env::temp_dir().join(format!("matrix-render-modules-{}", std::process::id()));
    if root.exists() {
        std::fs::remove_dir_all(&root).unwrap();
    }
    for (file, source) in [
        ("crates/render/src/lib.rs", "use web_sys::Window;"),
        ("crates/render/src/gl.rs", "use web_sys::Window;"),
        (
            "crates/render/src/gl/buffers.rs",
            "use web_sys::WebGlBuffer;",
        ),
        ("crates/render/src/camera/mod.rs", "mod fit;"),
        ("crates/render/src/camera/fit.rs", "use web_sys::Window;"),
        (
            "crates/render/src/palette.rs",
            "fn f() { js_sys::Array::new(); }",
        ),
        ("crates/render/src/notes.md", "web_sys is not rust here"),
    ] {
        let path = root.join(file);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, source).unwrap();
    }

    let violations = modules::render_violations(&root);
    std::fs::remove_dir_all(&root).unwrap();

    assert_eq!(
        violations.unwrap(),
        vec![
            "crates/render/src/camera/fit.rs: web_sys",
            "crates/render/src/palette.rs: js_sys",
        ]
    );
}

#[test]
fn a_crate_path_to_anything_but_a_compute_module_is_a_reach() {
    let source = r#"
        use crate::{attach, WebGlScene};
        use crate::camera::fixed;
        fn unavailable() -> crate::Unavailable { crate::palette::gray() }
    "#;

    assert_eq!(
        modules::browser_reaches(source, &["camera", "palette"]).unwrap(),
        vec!["crate::attach", "crate::WebGlScene", "crate::Unavailable"]
    );
}

#[test]
fn a_path_inside_a_macro_is_a_reach() {
    let source = r#"
        fn shown() {
            println!("{:?}", web_sys::window());
            let _ = vec![crate::gl::context(), crate::camera::fixed()];
        }
    "#;

    assert_eq!(
        modules::browser_reaches(source, &["camera"]).unwrap(),
        vec!["web_sys", "crate::gl"]
    );
}

#[test]
fn an_extern_crate_of_the_browser_is_a_reach() {
    let source = "extern crate web_sys as browser;";

    assert_eq!(
        modules::browser_reaches(source, &[]).unwrap(),
        vec!["web_sys"]
    );
}
