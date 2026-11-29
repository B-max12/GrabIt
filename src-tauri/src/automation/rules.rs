use crate::settings::RoutingRule;
use std::path::Path;

pub fn matches_rule(rule: &RoutingRule, filename: &str, category: &str) -> bool {
    if !rule.enabled {
        return false;
    }

    if let Some(ref cat) = rule.match_category {
        if !cat.trim().is_empty() && !cat.eq_ignore_ascii_case(category) {
            return false;
        }
    }

    if !rule.match_extensions.is_empty() {
        let ext = Path::new(filename)
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();

        let matches_ext = rule
            .match_extensions
            .iter()
            .any(|e| e.trim_start_matches('.').eq_ignore_ascii_case(&ext));

        if !matches_ext {
            return false;
        }
    }

    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_rule_matching() {
        let rule = RoutingRule {
            id: "1".into(),
            name: "Images".into(),
            enabled: true,
            match_category: Some("images".into()),
            match_extensions: vec!["jpg".into(), "png".into()],
            target_dir: "/path/to/images".into(),
        };

        assert!(matches_rule(&rule, "photo.jpg", "images"));
        assert!(matches_rule(&rule, "PHOTO.PNG", "images"));
        assert!(!matches_rule(&rule, "photo.gif", "images"));
        assert!(!matches_rule(&rule, "photo.jpg", "documents"));
    }
}
