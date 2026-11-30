use std::path::{Path, PathBuf};

use proc_macro2::{TokenStream, TokenTree};
use syn::visit::Visit;

pub fn engine_files(root: &Path) -> Result<Vec<PathBuf>, String> {
    let mut files = Vec::new();
    for krate in entries(&root.join("crates"))? {
        let build = krate.join("build.rs");
        if build.is_file() {
            files.push(build);
        }
        let src = krate.join("src");
        if src.is_dir() {
            rust_files(&src, &mut files)?;
        }
    }
    files.sort();
    Ok(files)
}

fn rust_files(dir: &Path, files: &mut Vec<PathBuf>) -> Result<(), String> {
    for path in entries(dir)? {
        if path.is_dir() {
            rust_files(&path, files)?;
        } else if path.extension().is_some_and(|extension| extension == "rs") {
            files.push(path);
        }
    }
    Ok(())
}

fn entries(dir: &Path) -> Result<Vec<PathBuf>, String> {
    std::fs::read_dir(dir)
        .and_then(|entries| {
            entries
                .map(|entry| entry.map(|entry| entry.path()))
                .collect()
        })
        .map_err(|error| format!("{}: {error}", dir.display()))
}

pub fn data_paths(source: &str) -> Result<Vec<String>, String> {
    let file = syn::parse_file(source).map_err(|error| error.to_string())?;
    let mut strings = Strings::default();
    strings.visit_file(&file);
    Ok(strings
        .0
        .into_iter()
        .filter(|text| text.starts_with("data/") || text.contains("/data/"))
        .collect())
}

#[derive(Default)]
struct Strings(Vec<String>);

impl Strings {
    fn tokens(&mut self, tokens: TokenStream) {
        let mut after_hash = false;
        for tree in tokens {
            match &tree {
                TokenTree::Group(group) => {
                    if !(after_hash && is_doc_attribute(group)) {
                        self.tokens(group.stream());
                    }
                }
                TokenTree::Literal(literal) => {
                    if let syn::Lit::Str(text) = syn::Lit::new(literal.clone()) {
                        self.0.push(text.value());
                    }
                }
                TokenTree::Ident(_) | TokenTree::Punct(_) => {}
            }
            after_hash = matches!(&tree, TokenTree::Punct(punct) if punct.as_char() == '#')
                || (after_hash
                    && matches!(&tree, TokenTree::Punct(punct) if punct.as_char() == '!'));
        }
    }
}

fn is_doc_attribute(group: &proc_macro2::Group) -> bool {
    group.delimiter() == proc_macro2::Delimiter::Bracket
        && matches!(group.stream().into_iter().next(), Some(TokenTree::Ident(ident)) if ident == "doc")
}

impl Visit<'_> for Strings {
    fn visit_lit_str(&mut self, text: &syn::LitStr) {
        self.0.push(text.value());
    }

    fn visit_attribute(&mut self, attribute: &syn::Attribute) {
        if !attribute.path().is_ident("doc") {
            syn::visit::visit_attribute(self, attribute);
        }
    }

    fn visit_macro(&mut self, mac: &syn::Macro) {
        self.tokens(mac.tokens.clone());
    }
}
