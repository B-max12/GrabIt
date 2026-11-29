#[cfg(test)]
mod tests {
    use super::super::chunk::{
        split_initial_ranges, ChunkRange, SharedState, MIN_STEAL_SIZE,
    };

    #[test]
    fn test_split_initial_ranges_empty_or_zero() {
        assert_eq!(split_initial_ranges(0, 4), Vec::<(u64, u64)>::new());
        assert_eq!(split_initial_ranges(100, 0), Vec::<(u64, u64)>::new());
    }

    #[test]
    fn test_split_initial_ranges_single_chunk() {
        let ranges = split_initial_ranges(1000, 1);
        assert_eq!(ranges, vec![(0, 999)]);
    }

    #[test]
    fn test_split_initial_ranges_even() {
        let ranges = split_initial_ranges(100, 4);
        assert_eq!(ranges.len(), 4);
        assert_eq!(ranges[0], (0, 24));
        assert_eq!(ranges[1], (25, 49));
        assert_eq!(ranges[2], (50, 74));
        assert_eq!(ranges[3], (75, 99));

        // Verify total coverage and contiguity
        let mut expected_start = 0;
        for (start, end) in ranges {
            assert_eq!(start, expected_start);
            assert!(end >= start);
            expected_start = end + 1;
        }
        assert_eq!(expected_start, 100);
    }

    #[test]
    fn test_split_initial_ranges_uneven() {
        let ranges = split_initial_ranges(100, 3);
        assert_eq!(ranges.len(), 3);
        assert_eq!(ranges[0], (0, 32));
        assert_eq!(ranges[1], (33, 65));
        assert_eq!(ranges[2], (66, 99));

        let mut expected_start = 0;
        for (start, end) in ranges {
            assert_eq!(start, expected_start);
            expected_start = end + 1;
        }
        assert_eq!(expected_start, 100);
    }

    #[test]
    fn test_work_stealing_adaptive_subdivision() {
        // 20 MB download split initially into 2 chunks of 10 MB
        let chunk0 = ChunkRange {
            id: "c0".to_string(),
            index: 0,
            start_byte: 0,
            end_byte: 9_999_999,
            current_byte: 10_000_000, // completed
            speed: 0,
            status: "completed".to_string(),
            worker_id: Some(0),
        };
        let chunk1 = ChunkRange {
            id: "c1".to_string(),
            index: 1,
            start_byte: 10_000_000,
            end_byte: 19_999_999,
            current_byte: 10_000_000, // 10 MB remaining
            speed: 1024 * 1024,
            status: "downloading".to_string(),
            worker_id: Some(1),
        };

        let mut state = SharedState::new(vec![chunk0, chunk1]);

        // Worker 0 is now idle and tries to acquire or steal
        let stolen_idx = state.acquire_or_steal_chunk(0);
        assert!(stolen_idx.is_some(), "Worker 0 should have stolen a chunk");
        let idx = stolen_idx.unwrap();
        assert_eq!(idx, 2);
        assert_eq!(state.chunks.len(), 3);

        // Target chunk 1 end_byte should have been shortened
        let original_chunk = &state.chunks[1];
        let stolen_chunk = &state.chunks[2];

        assert_eq!(original_chunk.status, "downloading");
        assert_eq!(stolen_chunk.status, "downloading");
        assert_eq!(stolen_chunk.worker_id, Some(0));

        // Original chunk: 10_000_000 ..= (new_start - 1)
        // Stolen chunk: new_start ..= 19_999_999
        assert_eq!(original_chunk.end_byte + 1, stolen_chunk.start_byte);
        assert_eq!(stolen_chunk.start_byte, stolen_chunk.current_byte);
        assert_eq!(stolen_chunk.end_byte, 19_999_999);

        // Verify remaining bytes calculation
        assert!(stolen_chunk.remaining_bytes() >= MIN_STEAL_SIZE / 2);
    }

    #[test]
    fn test_work_stealing_below_threshold_rejected() {
        // Active chunk with ~500 KB remaining (< 1 MB threshold)
        let chunk0 = ChunkRange {
            id: "c0".to_string(),
            index: 0,
            start_byte: 0,
            end_byte: 500_000,
            current_byte: 0,
            speed: 500_000,
            status: "downloading".to_string(),
            worker_id: Some(0),
        };

        let mut state = SharedState::new(vec![chunk0]);
        let steal_result = state.acquire_or_steal_chunk(1);
        assert_eq!(steal_result, None, "Should not steal when remaining < MIN_STEAL_SIZE");
    }

    #[test]
    fn test_all_completed_logic() {
        let mut chunk0 = ChunkRange {
            id: "c0".to_string(),
            index: 0,
            start_byte: 0,
            end_byte: 100,
            current_byte: 50,
            speed: 0,
            status: "downloading".to_string(),
            worker_id: Some(0),
        };
        let state = SharedState::new(vec![chunk0.clone()]);
        assert!(!state.all_completed());

        chunk0.current_byte = 101;
        chunk0.status = "completed".to_string();
        let state2 = SharedState::new(vec![chunk0]);
        assert!(state2.all_completed());
    }
}
