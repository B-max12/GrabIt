use tokio_util::sync::CancellationToken;

#[derive(Clone)]
pub struct ActiveTask {
    pub download_id: String,
    pub cancel_token: CancellationToken,
}

impl ActiveTask {
    pub fn new(download_id: String) -> Self {
        Self {
            download_id,
            cancel_token: CancellationToken::new(),
        }
    }

    pub fn cancel(&self) {
        self.cancel_token.cancel();
    }
}
