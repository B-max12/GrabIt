use crate::errors::Result;
use crate::settings::RoutingRule;
use std::path::{Path, PathBuf};

pub fn apply_routing_rules(
    current_path: &Path,
    filename: &str,
    category: &str,
    rules: &[RoutingRule],
) -> Result<Option<PathBuf>> {
    for rule in rules {
        if super::rules::matches_rule(rule, filename, category) {
            let target_dir = Path::new(&rule.target_dir);
            std::fs::create_dir_all(target_dir)?;

            let new_path = crate::filesystem::resolve_unique_path(target_dir, filename);
            if current_path != new_path {
                std::fs::rename(current_path, &new_path)?;
                return Ok(Some(new_path));
            }
        }
    }

    Ok(None)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_apply_routing_rules() {
        let temp_dir = std::env::temp_dir().join("grabit_test_routing");
        let _ = std::fs::remove_dir_all(&temp_dir);
        let src_dir = temp_dir.join("src");
        let dest_dir = temp_dir.join("dest");
        std::fs::create_dir_all(&src_dir).unwrap();
        std::fs::create_dir_all(&dest_dir).unwrap();

        let test_file = src_dir.join("document.pdf");
        std::fs::write(&test_file, b"content").unwrap();

        let rules = vec![RoutingRule {
            id: "1".into(),
            name: "PDFs".into(),
            enabled: true,
            match_category: None,
            match_extensions: vec!["pdf".into()],
            target_dir: dest_dir.to_string_lossy().to_string(),
        }];

        let moved = apply_routing_rules(&test_file, "document.pdf", "documents", &rules)
            .unwrap()
            .unwrap();

        assert!(moved.is_file());
        assert!(!test_file.exists());

        let _ = std::fs::remove_dir_all(&temp_dir);
    }
}
