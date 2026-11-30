use proc_macro2::{TokenStream, TokenTree};
use syn::visit::Visit;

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
        for tree in tokens {
            match tree {
                TokenTree::Group(group) => self.tokens(group.stream()),
                TokenTree::Literal(literal) => {
                    if let syn::Lit::Str(text) = syn::Lit::new(literal) {
                        self.0.push(text.value());
                    }
                }
                TokenTree::Ident(_) | TokenTree::Punct(_) => {}
            }
        }
    }
}

impl Visit<'_> for Strings {
    fn visit_lit_str(&mut self, text: &syn::LitStr) {
        self.0.push(text.value());
    }

    fn visit_macro(&mut self, mac: &syn::Macro) {
        self.tokens(mac.tokens.clone());
    }
}
