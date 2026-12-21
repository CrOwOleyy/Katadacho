//! The pairing QR code: which addresses of this PC to offer, the `katadacho://pair` link and its image.

use std::net::{IpAddr, Ipv4Addr};

use qrcode::render::svg;
use qrcode::{EcLevel, QrCode};

use super::files::percent_encode;

/// Adapters that only exist inside this PC (virtual machines, containers). A phone cannot reach them.
const VIRTUAL_MARKERS: &[&str] = &[
    "vethernet", "virtualbox", "vmware", "wsl", "docker", "hyper-v", "loopback", "bluetooth",
    // VPN tunnels: a phone on the Wi-Fi can never use their addresses.
    "wireguard", "tailscale", "zerotier", "openvpn",
];

pub fn is_virtual_interface(name: &str) -> bool {
    let name = name.to_lowercase();
    VIRTUAL_MARKERS.iter().any(|marker| name.contains(marker))
}

/// Keeps the addresses a phone on the same Wi-Fi could use, home networks first, without duplicates.
pub fn rank_addresses(addresses: Vec<Ipv4Addr>) -> Vec<Ipv4Addr> {
    let mut kept: Vec<Ipv4Addr> = addresses.into_iter().filter(|ip| ip.is_private()).collect();
    kept.sort_by_key(|ip| match ip.octets() {
        [192, 168, ..] => 0,
        [10, ..] => 1,
        _ => 2,
    });
    kept.dedup();
    let mut seen = std::collections::HashSet::new();
    kept.retain(|ip| seen.insert(*ip));
    kept
}

/// The IPv4 addresses of this PC on real networks.
pub fn local_addresses() -> Vec<Ipv4Addr> {
    let Ok(networks) = sysinfo::Networks::new_with_refreshed_list() else { return Vec::new() };
    let mut found = Vec::new();
    for (name, data) in &networks {
        if is_virtual_interface(&name.to_string_lossy()) {
            continue;
        }
        for network in data.ip_networks() {
            if let IpAddr::V4(ip) = network.addr {
                found.push(ip);
            }
        }
    }
    rank_addresses(found)
}

/// The link held by the QR code. See `docs/phone-protocol.md`, section Pairing.
pub fn pairing_uri(
    addresses: &[Ipv4Addr],
    port: u16,
    fingerprint: &str,
    pc_id: &str,
    pc_name: &str,
    token: &str,
) -> String {
    let hosts: Vec<String> = addresses.iter().map(Ipv4Addr::to_string).collect();
    format!(
        "katadacho://pair?v=1&h={}&p={port}&fp={fingerprint}&id={}&n={}&t={}",
        hosts.join(","),
        percent_encode(pc_id),
        percent_encode(pc_name),
        percent_encode(token),
    )
}

/// The QR code of `text` as an SVG image, black on white so any camera reads it.
pub fn qr_svg(text: &str) -> Result<String, String> {
    let code = QrCode::with_error_correction_level(text, EcLevel::M).map_err(|e| format!("Cannot make the QR code: {e}"))?;
    Ok(code
        .render()
        .min_dimensions(240, 240)
        .quiet_zone(true)
        .dark_color(svg::Color("#000000"))
        .light_color(svg::Color("#ffffff"))
        .build())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ip(text: &str) -> Ipv4Addr {
        text.parse().unwrap()
    }

    #[test]
    fn home_networks_come_first_and_public_or_link_local_ones_are_dropped() {
        let ranked = rank_addresses(vec![
            ip("172.20.0.1"),
            ip("10.0.0.7"),
            ip("169.254.1.1"),
            ip("192.168.1.20"),
            ip("8.8.8.8"),
            ip("127.0.0.1"),
        ]);
        assert_eq!(ranked, vec![ip("192.168.1.20"), ip("10.0.0.7"), ip("172.20.0.1")]);
    }

    #[test]
    fn the_same_address_is_listed_once() {
        assert_eq!(rank_addresses(vec![ip("192.168.1.2"), ip("10.0.0.1"), ip("192.168.1.2")]).len(), 2);
    }

    #[test]
    fn virtual_adapters_are_recognised() {
        for name in ["vEthernet (WSL)", "VirtualBox Host-Only Network", "VMware Network Adapter VMnet8", "docker0", "config_wireguard_Home", "Tailscale"] {
            assert!(is_virtual_interface(name), "{name}");
        }
        for name in ["Wi-Fi", "Ethernet", "wlan0", "eth0"] {
            assert!(!is_virtual_interface(name), "{name}");
        }
    }

    #[test]
    fn the_link_carries_everything_the_phone_needs() {
        let uri = pairing_uri(&[ip("192.168.1.20"), ip("10.0.0.7")], 47123, "ab12", "pc-id", "Ryad's PC", "tok_en-1");
        assert_eq!(
            uri,
            "katadacho://pair?v=1&h=192.168.1.20,10.0.0.7&p=47123&fp=ab12&id=pc-id&n=Ryad%27s%20PC&t=tok_en-1"
        );
    }

    #[test]
    fn names_with_special_characters_cannot_break_the_link() {
        let uri = pairing_uri(&[], 1, "ff", "id", "A&B=C#D", "t");
        assert!(uri.contains("n=A%26B%3DC%23D"));
        assert_eq!(uri.matches('&').count(), 6);
    }

    #[test]
    fn a_real_pairing_link_fits_in_a_qr_code() {
        let uri = pairing_uri(
            &[ip("192.168.1.20"), ip("10.0.0.7")],
            47123,
            &"a".repeat(64),
            &"b".repeat(22),
            "My very long computer name",
            &"c".repeat(43),
        );
        let svg = qr_svg(&uri).unwrap();
        assert!(svg.contains("<svg"));
        assert!(svg.contains("#000000") && svg.contains("#ffffff"));
    }
}
