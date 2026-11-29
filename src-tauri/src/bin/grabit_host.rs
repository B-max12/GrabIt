//! Dedicated native messaging host binary. The browser launches this (never
//! the GUI binary), so host mode is explicit with no stdin heuristics.

fn main() {
    grabit_lib::browser::host::run_host();
}
