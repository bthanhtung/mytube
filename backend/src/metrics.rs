//! Lightweight zero-dependency OS resource measurement (RSS memory & CPU time)
//! using direct POSIX `getrusage` + macOS/Linux RSS reads.

pub struct ProcessMetrics {
    pub rss_mb: f64,
    pub cpu_time_ms: f64,
}

pub fn read_process_metrics() -> ProcessMetrics {
    let cpu_time_ms = read_cpu_time_ms();
    let rss_mb = read_rss_mb();
    ProcessMetrics {
        rss_mb,
        cpu_time_ms,
    }
}

fn read_cpu_time_ms() -> f64 {
    unsafe {
        let mut usage: libc::rusage = std::mem::zeroed();
        if libc::getrusage(libc::RUSAGE_SELF, &mut usage) == 0 {
            let user_ms = (usage.ru_utime.tv_sec as f64) * 1000.0
                + (usage.ru_utime.tv_usec as f64) / 1000.0;
            let sys_ms = (usage.ru_stime.tv_sec as f64) * 1000.0
                + (usage.ru_stime.tv_usec as f64) / 1000.0;
            return ((user_ms + sys_ms) * 10.0).round() / 10.0;
        }
    }
    0.0
}

#[cfg(target_os = "macos")]
fn read_rss_mb() -> f64 {
    // On macOS, ru_maxrss in getrusage is in bytes.
    // We also try mach task_basic_info for current resident size (more accurate than peak).
    #[repr(C)]
    struct MachTaskBasicInfo {
        virtual_size: u64,
        resident_size: u64,
        resident_size_max: u64,
        user_time: [i32; 2],
        system_time: [i32; 2],
        policy: i32,
        suspend_count: i32,
    }

    const MACH_TASK_BASIC_INFO: u32 = 20;
    const MACH_TASK_BASIC_INFO_COUNT: u32 =
        (std::mem::size_of::<MachTaskBasicInfo>() / std::mem::size_of::<u32>()) as u32;

    unsafe extern "C" {
        fn mach_task_self() -> u32;
        fn task_info(
            target_task: u32,
            flavor: u32,
            task_info_out: *mut MachTaskBasicInfo,
            task_info_out_cnt: *mut u32,
        ) -> i32;
    }

    unsafe {
        let mut info: MachTaskBasicInfo = std::mem::zeroed();
        let mut count = MACH_TASK_BASIC_INFO_COUNT;
        let kr = task_info(
            mach_task_self(),
            MACH_TASK_BASIC_INFO,
            &mut info,
            &mut count,
        );
        if kr == 0 && info.resident_size > 0 {
            let mb = info.resident_size as f64 / (1024.0 * 1024.0);
            return (mb * 10.0).round() / 10.0;
        }

        let mut usage: libc::rusage = std::mem::zeroed();
        if libc::getrusage(libc::RUSAGE_SELF, &mut usage) == 0 {
            let mb = usage.ru_maxrss as f64 / (1024.0 * 1024.0);
            return (mb * 10.0).round() / 10.0;
        }
    }
    0.0
}

#[cfg(target_os = "linux")]
fn read_rss_mb() -> f64 {
    if let Ok(statm) = std::fs::read_to_string("/proc/self/statm") {
        if let Some(pages_str) = statm.split_whitespace().nth(1) {
            if let Ok(pages) = pages_str.parse::<u64>() {
                let page_size = unsafe { libc::sysconf(libc::_SC_PAGESIZE) } as u64;
                let mb = (pages * page_size) as f64 / (1024.0 * 1024.0);
                return (mb * 10.0).round() / 10.0;
            }
        }
    }
    unsafe {
        let mut usage: libc::rusage = std::mem::zeroed();
        if libc::getrusage(libc::RUSAGE_SELF, &mut usage) == 0 {
            // On Linux, ru_maxrss is in kilobytes
            let mb = usage.ru_maxrss as f64 / 1024.0;
            return (mb * 10.0).round() / 10.0;
        }
    }
    0.0
}

#[cfg(not(any(target_os = "macos", target_os = "linux")))]
fn read_rss_mb() -> f64 {
    0.0
}
