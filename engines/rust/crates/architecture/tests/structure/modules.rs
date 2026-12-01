use std::path::{Path, PathBuf};

use proc_macro2::{TokenStream, TokenTree};
use syn::visit::Visit;

/// The crates that call the browser, by the name code uses them with.
const BROWSER_CRATES: &[&str] = &["wasm_bindgen", "web_sys", "js_sys"];

/// The modules of `matrix-render` that call the browser. Every other module
/// computes only. RUST_ENGINE.md "렌더러" "모듈".
const BROWSER_MODULES: &[&str] = &["lib", "gl", "scene", "text"];

/// Each Rust file of a compute module of `matrix-render` with what in it
/// reaches the browser, as `file: reach`. A file belongs to the module of
/// its first component under `src/`: `camera.rs` and `camera/fit.rs` are
/// both `camera`.
pub fn render_violations(root: &Path) -> Result<Vec<String>, String> {
    let src = root.join("crates/render/src");
    let mut files = Vec::new();
    rust_files(&src, &mut files)?;
    let module_of = |path: &Path| {
        path.strip_prefix(&src)
            .ok()
            .and_then(|relative| relative.components().next())
            .and_then(|first| Path::new(first.as_os_str()).file_stem())
            .and_then(|stem| stem.to_str())
            .unwrap_or_default()
            .to_owned()
    };
    let mut compute: Vec<String> = files
        .iter()
        .map(|path| module_of(path))
        .filter(|module| !BROWSER_MODULES.contains(&module.as_str()))
        .collect();
    compute.sort();
    compute.dedup();
    let compute: Vec<&str> = compute.iter().map(String::as_str).collect();
    let mut violations = Vec::new();
    for path in &files {
        if !compute.contains(&module_of(path).as_str()) {
            continue;
        }
        let name = path
            .strip_prefix(root)
            .unwrap_or(path)
            .display()
            .to_string();
        let source = std::fs::read_to_string(path).map_err(|error| format!("{name}: {error}"))?;
        for reach in
            browser_reaches(&source, &compute).map_err(|error| format!("{name}: {error}"))?
        {
            violations.push(format!("{name}: {reach}"));
        }
    }
    violations.sort();
    Ok(violations)
}

fn rust_files(dir: &Path, files: &mut Vec<PathBuf>) -> Result<(), String> {
    let entries = std::fs::read_dir(dir).map_err(|error| format!("{}: {error}", dir.display()))?;
    for entry in entries {
        let path = entry.map_err(|error| error.to_string())?.path();
        if path.is_dir() {
            rust_files(&path, files)?;
        } else if path.extension().is_some_and(|extension| extension == "rs") {
            files.push(path);
        }
    }
    Ok(())
}

/// The paths in `source` that reach the browser, in the order they appear:
/// a browser crate, a `crate::` path to anything but one of the `compute`
/// modules (so also what `lib.rs` re-exports from a browser module), and a
/// `super::` path to a browser module. Paths inside macros and `extern
/// crate` count.
pub fn browser_reaches(source: &str, compute: &[&str]) -> Result<Vec<String>, String> {
    let file = syn::parse_file(source).map_err(|error| error.to_string())?;
    let mut reaches = Reaches {
        compute,
        found: Vec::new(),
    };
    reaches.visit_file(&file);
    Ok(reaches.found)
}

struct Reaches<'a> {
    compute: &'a [&'a str],
    found: Vec<String>,
}

impl Reaches<'_> {
    fn check(&mut self, segments: &[String]) {
        match segments {
            [first, ..] if BROWSER_CRATES.contains(&first.as_str()) => {
                self.found.push(first.clone());
            }
            [root, item, ..] if root == "crate" && !self.compute.contains(&item.as_str()) => {
                self.found.push(format!("{root}::{item}"));
            }
            [root, module, ..] if root == "super" && BROWSER_MODULES.contains(&module.as_str()) => {
                self.found.push(format!("{root}::{module}"));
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

    /// Checks each path written in `tokens`, as idents joined by `::`.
    fn tokens(&mut self, tokens: TokenStream) {
        let mut path: Vec<String> = Vec::new();
        let mut colons = 0;
        for tree in tokens {
            match tree {
                TokenTree::Ident(ident) => {
                    if colons != 2 {
                        self.end(&mut path);
                    }
                    path.push(ident.to_string());
                    colons = 0;
                }
                TokenTree::Punct(punct) if punct.as_char() == ':' => colons += 1,
                TokenTree::Group(group) => {
                    self.end(&mut path);
                    colons = 0;
                    self.tokens(group.stream());
                }
                TokenTree::Punct(_) | TokenTree::Literal(_) => {
                    self.end(&mut path);
                    colons = 0;
                }
            }
        }
        self.end(&mut path);
    }

    fn end(&mut self, path: &mut Vec<String>) {
        if !path.is_empty() {
            self.check(path);
            path.clear();
        }
    }
}

impl Visit<'_> for Reaches<'_> {
    fn visit_item_use(&mut self, item: &syn::ItemUse) {
        self.use_tree(&item.tree, &mut Vec::new());
    }

    fn visit_item_extern_crate(&mut self, item: &syn::ItemExternCrate) {
        self.check(&[item.ident.to_string()]);
    }

    fn visit_macro(&mut self, mac: &syn::Macro) {
        self.visit_path(&mac.path);
        self.tokens(mac.tokens.clone());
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
