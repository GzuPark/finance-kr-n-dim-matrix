use std::path::Path;

use syn::visit::Visit;

/// The crates that call the browser, by the name code uses them with.
const BROWSER_CRATES: &[&str] = &["wasm_bindgen", "web_sys", "js_sys"];

/// The modules of `matrix-render` that call the browser. Every other module
/// computes only. RUST_ENGINE.md "렌더러" "모듈".
const BROWSER_MODULES: &[&str] = &["lib", "gl", "scene", "text"];

/// Each compute module of `matrix-render` with what in it reaches the
/// browser, as `file: reach`.
pub fn render_violations(root: &Path) -> Result<Vec<String>, String> {
    let src = root.join("crates/render/src");
    let mut violations = Vec::new();
    for entry in std::fs::read_dir(&src).map_err(|error| format!("{}: {error}", src.display()))? {
        let path = entry.map_err(|error| error.to_string())?.path();
        let Some(module) = path.file_stem().and_then(|stem| stem.to_str()) else {
            continue;
        };
        if BROWSER_MODULES.contains(&module) {
            continue;
        }
        let name = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .display()
            .to_string();
        let source = std::fs::read_to_string(&path).map_err(|error| format!("{name}: {error}"))?;
        for reach in browser_reaches(&source).map_err(|error| format!("{name}: {error}"))? {
            violations.push(format!("{name}: {reach}"));
        }
    }
    violations.sort();
    Ok(violations)
}

/// The paths in `source` that name a browser crate, or a browser module of
/// the same crate, in the order they appear.
pub fn browser_reaches(source: &str) -> Result<Vec<String>, String> {
    let file = syn::parse_file(source).map_err(|error| error.to_string())?;
    let mut reaches = Reaches::default();
    reaches.visit_file(&file);
    Ok(reaches.0)
}

#[derive(Default)]
struct Reaches(Vec<String>);

impl Reaches {
    fn check(&mut self, segments: &[String]) {
        match segments {
            [first, ..] if BROWSER_CRATES.contains(&first.as_str()) => self.0.push(first.clone()),
            [root, module, ..]
                if matches!(root.as_str(), "crate" | "super")
                    && BROWSER_MODULES.contains(&module.as_str()) =>
            {
                self.0.push(format!("{root}::{module}"));
            }
            _ => {}
        }
    }

    fn use_tree(&mut self, tree: &syn::UseTree, prefix: &mut Vec<String>) {
        match tree {
            syn::UseTree::Path(path) => {
                prefix.push(path.ident.to_string());
                self.use_tree(&path.tree, prefix);
                prefix.pop();
            }
            syn::UseTree::Name(name) => self.leaf(prefix, &name.ident),
            syn::UseTree::Rename(rename) => self.leaf(prefix, &rename.ident),
            syn::UseTree::Glob(_) => self.check(prefix),
            syn::UseTree::Group(group) => {
                for tree in &group.items {
                    self.use_tree(tree, prefix);
                }
            }
        }
    }

    fn leaf(&mut self, prefix: &[String], ident: &syn::Ident) {
        let mut segments = prefix.to_vec();
        segments.push(ident.to_string());
        self.check(&segments);
    }
}

impl Visit<'_> for Reaches {
    fn visit_item_use(&mut self, item: &syn::ItemUse) {
        self.use_tree(&item.tree, &mut Vec::new());
    }

    fn visit_path(&mut self, path: &syn::Path) {
        let segments: Vec<String> = path
            .segments
            .iter()
            .map(|segment| segment.ident.to_string())
            .collect();
        self.check(&segments);
        syn::visit::visit_path(self, path);
    }
}
