//! Only signed release metadata controls the download. Never execute a URL from a feed.
use ring::{digest, signature};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

const RELEASES: &str = "https://github.com/svaticalm/CalmCode/releases";
const KEY: &str = include_str!("update-key.hex");
const MAX_SIZE: u64 = 1024 * 1024 * 1024;
type Result<T> = std::result::Result<T, &'static str>;

#[derive(Clone, Debug)]
pub(super) struct Release {
    pub version: String,
    pub size: u64,
    hash: [u8; 32],
}

fn bytes<const N: usize>(text: &str) -> Result<[u8; N]> {
    if text.len() != 2 * N || !text.is_ascii() {
        return Err("hex");
    }
    let mut out = [0; N];
    for (i, b) in out.iter_mut().enumerate() {
        *b = u8::from_str_radix(&text[i * 2..i * 2 + 2], 16).map_err(|_| "hex")?;
    }
    Ok(out)
}

fn version(text: &str) -> Result<[u32; 3]> {
    let mut nums = text.split('.');
    let mut result = [0; 3];
    for part in &mut result {
        let n = nums.next().ok_or("version")?;
        *part = n.parse().map_err(|_| "version")?;
        if part.to_string() != n {
            return Err("version");
        }
    }
    if nums.next().is_some() {
        return Err("version");
    }
    Ok(result)
}

fn parse(text: &str, key: &str, current: &str) -> Result<Option<Release>> {
    let (signed, sig) = text.trim_end().rsplit_once('/').ok_or("manifest")?;
    signature::UnparsedPublicKey::new(&signature::ED25519, bytes::<32>(key.trim())?)
        .verify(signed.as_bytes(), &bytes::<64>(sig)?)
        .map_err(|_| "signature")?;
    let fields = signed.split('/').collect::<Vec<_>>();
    let ["CalmCode", "windows-x64", tag, len, hash] = fields.as_slice() else {
        return Err("manifest");
    };
    let size = len.parse::<u64>().map_err(|_| "size")?;
    if !(1..=MAX_SIZE).contains(&size) {
        return Err("size");
    }
    let release = Release {
        version: tag.to_string(),
        size,
        hash: bytes(hash)?,
    };
    Ok((version(tag)? > version(current)?).then_some(release))
}

fn get(url: &str, secs: u64) -> Result<ureq::Body> {
    let config = net_trust::agent_config()
        .https_only(true)
        .max_redirects(5)
        .timeout_connect(Some(Duration::from_secs(12)))
        .timeout_global(Some(Duration::from_secs(secs)))
        .build();
    let response = net_trust::build_agent(config)
        .get(url)
        .header("User-Agent", "CalmCode-Windows")
        .header("Cache-Control", "no-cache")
        .call()
        .map_err(|_| "network")?;
    if response.status() != 200 {
        return Err("network");
    }
    Ok(response.into_body())
}

pub(super) fn check(current: &str) -> Result<Option<Release>> {
    let text = get(&format!("{RELEASES}/latest/download/update.txt"), 30)?
        .with_config()
        .limit(1024)
        .read_to_string()
        .map_err(|_| "manifest")?;
    parse(&text, KEY, current)
}

fn copy_checked(
    mut input: impl Read,
    mut out: impl Write,
    release: &Release,
    mut progress: impl FnMut(u64),
) -> Result<()> {
    let mut digest = digest::Context::new(&digest::SHA256);
    let mut buf = vec![0; 128 * 1024];
    let mut total = 0;
    loop {
        let n = input.read(&mut buf).map_err(|_| "network")?;
        if n == 0 {
            break;
        }
        total += n as u64;
        if total > release.size {
            return Err("size");
        }
        digest.update(&buf[..n]);
        out.write_all(&buf[..n]).map_err(|_| "disk")?;
        progress(total);
    }
    if total != release.size || digest.finish().as_ref() != release.hash {
        return Err("checksum");
    }
    Ok(())
}

pub(super) fn download(
    dir: &Path,
    release: &Release,
    progress: impl FnMut(u64),
) -> Result<PathBuf> {
    std::fs::create_dir_all(dir).map_err(|_| "disk")?;
    let dest = dir.join(format!("CalmCode-Setup-{}-x64.exe", release.version));
    if let Ok(file) = std::fs::File::open(&dest) {
        if copy_checked(file, std::io::sink(), release, |_| {}).is_ok() {
            return Ok(dest);
        }
    }
    let body = get(
        &format!(
            "{RELEASES}/download/v{}/CalmCode-Setup-x64.exe",
            release.version
        ),
        1800,
    )?;
    let tmp = dest.with_extension(format!("{}.part", std::process::id()));
    let mut file = std::fs::File::create_new(&tmp).map_err(|_| "disk")?;
    let result = copy_checked(body.into_reader(), &mut file, release, progress)
        .and_then(|_| file.sync_all().map_err(|_| "disk"));
    drop(file);
    let result = result.and_then(|_| std::fs::rename(&tmp, &dest).map_err(|_| "disk"));
    if result.is_err() {
        let _ = std::fs::remove_file(tmp);
    }
    result.map(|_| dest)
}

// Deny writes and replacement until CreateProcess has opened the verified image.
pub(super) fn verified(path: &Path, release: &Release) -> Result<std::fs::File> {
    use std::os::windows::fs::OpenOptionsExt;
    let file = std::fs::OpenOptions::new()
        .read(true)
        .share_mode(1)
        .open(path)
        .map_err(|_| "disk")?;
    copy_checked(&file, std::io::sink(), release, |_| {})?;
    Ok(file)
}
