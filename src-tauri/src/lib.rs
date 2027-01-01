mod monitor;

use std::{
    collections::HashMap,
    fs,
    io::{self, ErrorKind, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use tauri::{
    menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_notification::NotificationExt;

const ARG_MINIMIZADO: &str = "--minimizado";
const ARQUIVOS: [&str; 2] = ["config.json", "estado.json"];
const PREFIXO_COPIA: &str = "estado-corrompido-";
/// O app.js reconhece este texto: só com ele uma falha de leitura quer dizer conteúdo ilegível.
const ERRO_NAO_UTF8: &str = "o arquivo não é um texto UTF-8 válido";

/// Alarmes nomeados ("timer", "ancora"). Reagendar uma chave invalida o alarme anterior dela.
#[derive(Default)]
struct Alarmes {
    geracao: AtomicU64,
    ativos: Mutex<HashMap<String, u64>>,
}

/// Pasta dos dados do usuário: %APPDATA%\ritmo
fn pasta(app: &AppHandle) -> Result<PathBuf, String> {
    let d = app.path().config_dir().map_err(|e| e.to_string())?.join("ritmo");
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

/// Além dos arquivos do app, só a cópia de um estado.json com erro:
/// "estado-corrompido-<data e hora>.json", com o miolo limitado a dígitos e hífens.
fn permitido(nome: &str) -> bool {
    ARQUIVOS.contains(&nome)
        || nome
            .strip_prefix(PREFIXO_COPIA)
            .and_then(|resto| resto.strip_suffix(".json"))
            .is_some_and(|quando| !quando.is_empty() && quando.bytes().all(|b| b.is_ascii_digit() || b == b'-'))
}

fn caminho(app: &AppHandle, nome: &str) -> Result<PathBuf, String> {
    if !permitido(nome) {
        return Err(format!("arquivo não permitido: {nome}"));
    }
    Ok(pasta(app)?.join(nome))
}

#[tauri::command]
fn ler_arquivo(app: AppHandle, nome: String) -> Result<Option<String>, String> {
    ler(&caminho(&app, &nome)?)
}

/// `None` só quando o arquivo não existe. Não conseguir consultar é erro: o app grava por cima do que não existe.
fn ler(p: &Path) -> Result<Option<String>, String> {
    let bytes = match fs::read(p) {
        Ok(b) => b,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e.to_string()),
    };
    String::from_utf8(bytes).map(Some).map_err(|_| ERRO_NAO_UTF8.to_string())
}

/// Guarda uma cópia do estado.json com erro antes que o app salve por cima dele e devolve o nome dela.
/// `quando` é a data e hora local, só com dígitos e hífens.
#[tauri::command]
fn preservar_estado(app: AppHandle, quando: String) -> Result<String, String> {
    copiar_estado(&pasta(&app)?, &quando, fs::File::sync_all)
}

/// Copia os bytes como estão: o arquivo pode nem ser texto. Se já houver uma cópia igual, fica com ela;
/// se o nome já for de outro conteúdo, numera ("-2", "-3"...). Nunca escreve sobre uma cópia que já existe.
/// Só devolve o nome depois de `sincronizar` levar a cópia ao disco: em seguida o app salva por cima do original.
fn copiar_estado(dir: &Path, quando: &str, sincronizar: impl Fn(&fs::File) -> io::Result<()>) -> Result<String, String> {
    let bytes = fs::read(dir.join("estado.json")).map_err(|e| e.to_string())?;
    let mut nome = format!("{PREFIXO_COPIA}{quando}.json");
    if !permitido(&nome) {
        return Err(format!("arquivo não permitido: {nome}"));
    }
    if let Some(igual) = copia_igual(dir, &bytes, &sincronizar) {
        return Ok(igual);
    }
    let mut n = 1;
    let mut f = loop {
        match fs::File::create_new(dir.join(&nome)) {
            Ok(f) => break f,
            Err(e) if e.kind() == ErrorKind::AlreadyExists => {
                n += 1;
                nome = format!("{PREFIXO_COPIA}{quando}-{n}.json");
            }
            Err(e) => return Err(e.to_string()),
        }
    };
    if let Err(e) = f.write_all(&bytes).and_then(|()| sincronizar(&f)) {
        drop(f);
        let _ = fs::remove_file(dir.join(&nome)); // cópia pela metade
        return Err(e.to_string());
    }
    Ok(nome)
}

/// Nome de uma cópia já guardada com exatamente estes bytes. A que não der para ler ou sincronizar conta como
/// diferente: o app pode ter fechado antes de ela chegar ao disco.
fn copia_igual(dir: &Path, bytes: &[u8], sincronizar: &impl Fn(&fs::File) -> io::Result<()>) -> Option<String> {
    fs::read_dir(dir).ok()?.flatten().find_map(|item| {
        let nome = item.file_name().into_string().ok()?;
        let igual = nome.starts_with(PREFIXO_COPIA)
            && permitido(&nome)
            && item.metadata().is_ok_and(|m| m.len() == bytes.len() as u64)
            && fs::read(item.path()).is_ok_and(|b| b == bytes)
            && fs::OpenOptions::new().write(true).open(item.path()).and_then(|f| sincronizar(&f)).is_ok();
        igual.then_some(nome)
    })
}

#[tauri::command]
fn salvar_arquivo(app: AppHandle, nome: String, conteudo: String) -> Result<(), String> {
    salvar(&caminho(&app, &nome)?, &conteudo, fs::File::sync_all)
}

/// Escreve num temporário e renomeia, para não corromper o arquivo se o app fechar no meio.
/// O temporário só toma o lugar do arquivo depois de `sincronizar` levá-lo ao disco: sem isso, uma queda de
/// energia pode deixar o nome novo apontando para um conteúdo que nunca foi escrito.
fn salvar(p: &Path, conteudo: &str, sincronizar: impl Fn(&fs::File) -> io::Result<()>) -> Result<(), String> {
    let tmp = p.with_extension("tmp");
    fs::File::create(&tmp)
        .and_then(|mut f| f.write_all(conteudo.as_bytes()).and_then(|()| sincronizar(&f)))
        .map_err(|e| e.to_string())?;
    fs::rename(&tmp, p).map_err(|e| e.to_string())
}

#[tauri::command]
fn abrir_pasta(app: AppHandle) -> Result<(), String> {
    std::process::Command::new("explorer")
        .arg(pasta(&app)?)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Agenda uma notificação nativa para `quando_ms` (epoch em ms) e emite "alarme" com a chave.
/// Roda no Rust para disparar na hora mesmo com a janela principal escondida.
#[tauri::command]
fn agendar(app: AppHandle, chave: String, quando_ms: u64, titulo: String, corpo: String) {
    let estado = app.state::<Alarmes>();
    let geracao = estado.geracao.fetch_add(1, Ordering::SeqCst) + 1;
    estado.ativos.lock().unwrap().insert(chave.clone(), geracao);
    let app = app.clone();
    thread::spawn(move || {
        let agora = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_millis() as u64;
        thread::sleep(Duration::from_millis(quando_ms.saturating_sub(agora)));
        let estado = app.state::<Alarmes>();
        let vale = estado.ativos.lock().unwrap().get(&chave) == Some(&geracao);
        if vale {
            estado.ativos.lock().unwrap().remove(&chave);
            let _ = app.notification().builder().title(titulo).body(corpo).show();
            let _ = app.emit("alarme", chave);
        }
    });
}

#[tauri::command]
fn cancelar(app: AppHandle, chave: String) {
    app.state::<Alarmes>().ativos.lock().unwrap().remove(&chave);
}

/// Sem argumento: lê o estado. Com `ligar`: liga/desliga e devolve o estado novo.
#[tauri::command]
fn autostart(app: AppHandle, ligar: Option<bool>) -> Result<bool, String> {
    let m = app.autolaunch();
    match ligar {
        Some(true) => m.enable().map_err(|e| e.to_string())?,
        Some(false) => m.disable().map_err(|e| e.to_string())?,
        None => {}
    }
    m.is_enabled().map_err(|e| e.to_string())
}

/// Sem argumento: alterna. Devolve se o widget ficou visível.
#[tauri::command]
fn widget(app: AppHandle, mostrar: Option<bool>) -> Result<bool, String> {
    let w = app.get_webview_window("mini").ok_or("widget não existe")?;
    let visivel = w.is_visible().map_err(|e| e.to_string())?;
    let alvo = mostrar.unwrap_or(!visivel);
    if alvo {
        if !visivel {
            posicionar_widget(&app);
        }
        w.show().map_err(|e| e.to_string())?;
    } else {
        w.hide().map_err(|e| e.to_string())?;
    }
    Ok(alvo)
}

/// Canto superior direito do monitor da janela principal, na primeira vez.
fn posicionar_widget(app: &AppHandle) {
    static POSICIONADO: std::sync::Once = std::sync::Once::new();
    POSICIONADO.call_once(|| {
        let (Some(main), Some(mini)) = (app.get_webview_window("main"), app.get_webview_window("mini")) else { return };
        let Ok(Some(mon)) = main.current_monitor().or_else(|_| main.primary_monitor()) else { return };
        let Ok(tam) = mini.outer_size() else { return };
        let area = mon.work_area();
        let margem = (16.0 * mon.scale_factor()) as i32;
        let x = area.position.x + area.size.width as i32 - tam.width as i32 - margem;
        let y = area.position.y + margem;
        let _ = mini.set_position(PhysicalPosition::new(x, y));
    });
}

#[tauri::command]
fn mostrar_principal(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

pub fn run() {
    tauri::Builder::default()
        // Precisa ser o primeiro plugin: abrir o app de novo só traz a janela existente.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            mostrar_principal(app.clone());
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![ARG_MINIMIZADO])))
        .manage(Alarmes::default())
        .invoke_handler(tauri::generate_handler![
            ler_arquivo,
            salvar_arquivo,
            preservar_estado,
            abrir_pasta,
            agendar,
            cancelar,
            autostart,
            widget,
            mostrar_principal
        ])
        .setup(|app| {
            let abrir = MenuItemBuilder::with_id("abrir", "Abrir o ritmo").build(app)?;
            let foco = MenuItemBuilder::with_id("foco", "Iniciar foco").build(app)?;
            let widget_item = MenuItemBuilder::with_id("widget", "Mostrar/ocultar widget").build(app)?;
            let sair = MenuItemBuilder::with_id("sair", "Sair").build(app)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let menu = MenuBuilder::new(app).items(&[&abrir, &foco, &widget_item, &sep, &sair]).build()?;

            TrayIconBuilder::with_id("ritmo")
                .icon(app.default_window_icon().cloned().ok_or("sem ícone")?)
                .tooltip("ritmo")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, ev| match ev.id().as_ref() {
                    "abrir" => mostrar_principal(app.clone()),
                    "foco" => {
                        mostrar_principal(app.clone());
                        let _ = app.emit("navegar", "foco");
                    }
                    "widget" => {
                        let _ = widget(app.clone(), None);
                    }
                    "sair" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                        mostrar_principal(tray.app_handle().clone());
                    }
                })
                .build(app)?;

            monitor::iniciar(app.handle().clone());

            // Iniciado pelo Windows: só o widget. Aberto pela pessoa: a janela principal.
            if std::env::args().any(|a| a == ARG_MINIMIZADO) {
                let _ = widget(app.handle().clone(), Some(true));
            } else {
                mostrar_principal(app.handle().clone());
            }
            Ok(())
        })
        // Fechar qualquer janela só esconde; sair é pelo menu da bandeja.
        .on_window_event(|janela, ev| {
            if let WindowEvent::CloseRequested { api, .. } = ev {
                api.prevent_close();
                let _ = janela.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o ritmo");
}

#[cfg(test)]
mod testes {
    use super::*;

    #[test]
    fn aceita_os_arquivos_do_app_e_a_copia_do_estado_corrompido() {
        assert!(permitido("config.json"));
        assert!(permitido("estado.json"));
        assert!(permitido("estado-corrompido-2026-12-29-100000.json"));
    }

    #[test]
    fn recusa_qualquer_outro_nome() {
        for nome in [
            "",
            "outro.json",
            "../estado.json",
            "estado-corrompido-.json",
            "estado-corrompido-2026.exe",
            "estado-corrompido-../../x.json",
            "estado-corrompido-..\\x.json",
            "estado-corrompido-C:1.json",
        ] {
            assert!(!permitido(nome), "{nome}");
        }
    }

    /// Pasta temporária com um estado.json sintético, apagada no fim do teste.
    struct Pasta(PathBuf);

    impl Pasta {
        fn com_estado(bytes: &[u8]) -> Self {
            static N: AtomicU64 = AtomicU64::new(0);
            let d = std::env::temp_dir().join(format!("ritmo-teste-{}-{}", std::process::id(), N.fetch_add(1, Ordering::SeqCst)));
            fs::create_dir(&d).unwrap();
            let p = Self(d);
            p.gravar(bytes);
            p
        }

        fn gravar(&self, bytes: &[u8]) {
            fs::write(self.0.join("estado.json"), bytes).unwrap();
        }

        fn ler(&self, nome: &str) -> Vec<u8> {
            fs::read(self.0.join(nome)).unwrap()
        }

        fn arquivos(&self) -> Vec<String> {
            let mut v: Vec<String> =
                fs::read_dir(&self.0).unwrap().map(|e| e.unwrap().file_name().into_string().unwrap()).collect();
            v.sort();
            v
        }
    }

    impl Drop for Pasta {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    const NAO_UTF8: &[u8] = b"{\"tarefas\":[{\"texto\":\"revis\xe3o\"}]}\x00\xff\xfe";

    #[test]
    fn estado_que_nao_e_utf8_e_copiado_byte_a_byte() {
        let p = Pasta::com_estado(NAO_UTF8);
        let copia = copiar_estado(&p.0, "2026-12-29-100000", fs::File::sync_all).expect("deveria copiar mesmo sem conseguir ler como texto");
        assert_eq!(copia, "estado-corrompido-2026-12-29-100000.json");
        assert_eq!(p.ler(&copia), NAO_UTF8);
        assert_eq!(p.ler("estado.json"), NAO_UTF8);
        assert_eq!(ler(&p.0.join("estado.json")), Err("o arquivo não é um texto UTF-8 válido".to_string()));
    }

    #[test]
    fn so_arquivo_inexistente_conta_como_sem_estado() {
        let p = Pasta::com_estado(b"{}");
        assert_eq!(ler(&p.0.join("estado.json")), Ok(Some("{}".to_string())));
        assert_eq!(ler(&p.0.join("config.json")), Ok(None));
        // Caminho que o sistema nem consegue consultar: exists() também diz false.
        let inconsultavel = p.0.join("estado\0.json");
        assert!(!inconsultavel.exists());
        let erro = ler(&inconsultavel).expect_err("não conseguir consultar não é o mesmo que não existir");
        assert_ne!(erro, ERRO_NAO_UTF8);
    }

    /// Preso por outro programa: nem "sem estado", nem conteúdo ilegível.
    #[cfg(windows)]
    #[test]
    fn arquivo_preso_por_outro_programa_e_erro_de_leitura() {
        use std::os::windows::fs::OpenOptionsExt;
        let p = Pasta::com_estado(b"{}");
        let caminho = p.0.join("estado.json");
        let preso = fs::OpenOptions::new().read(true).share_mode(0).open(&caminho).unwrap();
        let erro = ler(&caminho).expect_err("o arquivo está preso");
        assert_ne!(erro, ERRO_NAO_UTF8);
        drop(preso);
        assert_eq!(ler(&caminho), Ok(Some("{}".to_string())));
    }

    #[test]
    fn a_copia_so_aceita_os_nomes_permitidos() {
        let p = Pasta::com_estado(b"{");
        for quando in ["", "../x", "..\\x", "C:1", "2026.json/../x"] {
            assert!(copiar_estado(&p.0, quando, fs::File::sync_all).is_err(), "{quando}");
        }
        assert_eq!(p.arquivos(), ["estado.json"]);
    }

    #[test]
    fn abrir_de_novo_com_o_mesmo_estado_nao_acumula_copias() {
        let p = Pasta::com_estado(NAO_UTF8);
        let primeira = copiar_estado(&p.0, "2026-12-29-100000", fs::File::sync_all).unwrap();
        for quando in ["2026-12-29-100000", "2026-12-29-110000", "2026-12-30-080000"] {
            assert_eq!(copiar_estado(&p.0, quando, fs::File::sync_all), Ok(primeira.clone()));
        }
        assert_eq!(p.arquivos(), ["estado-corrompido-2026-12-29-100000.json", "estado.json"]);

        // Outro erro no meio não faz o primeiro ser copiado de novo.
        p.gravar(b"{");
        copiar_estado(&p.0, "2026-12-31-080000", fs::File::sync_all).unwrap();
        p.gravar(NAO_UTF8);
        assert_eq!(copiar_estado(&p.0, "2027-01-01-080000", fs::File::sync_all), Ok(primeira));
        assert_eq!(p.arquivos().len(), 3);
    }

    #[test]
    fn estados_diferentes_no_mesmo_segundo_ganham_nomes_diferentes() {
        let p = Pasta::com_estado(b"");
        // Mesmo tamanho, prefixo um do outro e vazio: nenhum pode passar por repetido.
        let estados: [&[u8]; 5] = [b"{\"a\"", b"{\"b\"", b"{", b"", NAO_UTF8];
        let mut copias = vec![];
        for e in estados {
            p.gravar(e);
            copias.push(copiar_estado(&p.0, "2026-12-29-100000", fs::File::sync_all).unwrap());
        }
        assert_eq!(copias[0], "estado-corrompido-2026-12-29-100000.json");
        assert_eq!(copias[1], "estado-corrompido-2026-12-29-100000-2.json");
        for (copia, e) in copias.iter().zip(estados) {
            assert!(permitido(copia), "{copia}");
            assert_eq!(p.ler(copia), e, "{copia}");
        }
        assert_eq!(p.arquivos().len(), 6);
    }

    #[test]
    fn a_copia_so_vale_depois_de_ir_para_o_disco() {
        let p = Pasta::com_estado(NAO_UTF8);
        let falha = |_: &fs::File| Err(io::Error::other("disco removido"));
        assert_eq!(copiar_estado(&p.0, "2026-12-29-100000", falha), Err("disco removido".to_string()));
        assert_eq!(p.arquivos(), ["estado.json"]); // nem a cópia que talvez não esteja inteira no disco
        assert_eq!(p.ler("estado.json"), NAO_UTF8);

        // A cópia nova é sincronizada depois de escrita; a que já existia, antes de valer como repetida.
        let sincronizadas = std::cell::RefCell::new(vec![]);
        let anotar = |f: &fs::File| {
            sincronizadas.borrow_mut().push(f.metadata()?.len());
            f.sync_all()
        };
        let copia = copiar_estado(&p.0, "2026-12-29-100000", anotar).unwrap();
        assert_eq!(*sincronizadas.borrow(), [NAO_UTF8.len() as u64]);
        assert_eq!(copiar_estado(&p.0, "2026-12-29-110000", anotar), Ok(copia.clone()));
        assert_eq!(*sincronizadas.borrow(), [NAO_UTF8.len() as u64; 2]);
        assert!(copiar_estado(&p.0, "2026-12-29-120000", falha).is_err());
        assert_eq!(p.arquivos(), [copia, "estado.json".to_string()]);
    }

    #[test]
    fn o_estado_novo_so_toma_o_lugar_do_antigo_depois_de_ir_para_o_disco() {
        let p = Pasta::com_estado(b"antigo");
        let caminho = p.0.join("estado.json");
        let falha = |_: &fs::File| Err(io::Error::other("disco removido"));
        assert_eq!(salvar(&caminho, "novo estado", falha), Err("disco removido".to_string()));
        assert_eq!(p.ler("estado.json"), b"antigo");

        // Sincroniza o temporário já escrito por inteiro, com o arquivo antigo ainda no lugar.
        let sincronizadas = std::cell::RefCell::new(vec![]);
        let anotar = |f: &fs::File| {
            sincronizadas.borrow_mut().push((f.metadata()?.len(), p.ler("estado.json")));
            f.sync_all()
        };
        assert_eq!(salvar(&caminho, "novo estado", anotar), Ok(()));
        assert_eq!(*sincronizadas.borrow(), [(11, b"antigo".to_vec())]);
        assert_eq!(p.ler("estado.json"), b"novo estado");
        assert_eq!(p.arquivos(), ["estado.json"]);

        // Na primeira execução ainda não há arquivo.
        assert_eq!(salvar(&p.0.join("config.json"), "{}", fs::File::sync_all), Ok(()));
        assert_eq!(p.ler("config.json"), b"{}");
    }

    #[test]
    fn so_uma_copia_do_app_conta_como_repetida() {
        let p = Pasta::com_estado(b"{");
        fs::write(p.0.join("outro.json"), b"{").unwrap();
        fs::write(p.0.join("config.json"), b"{").unwrap();
        fs::create_dir(p.0.join("estado-corrompido-1.json")).unwrap(); // ilegível como arquivo
        assert_eq!(copiar_estado(&p.0, "2026-12-29-100000", fs::File::sync_all).unwrap(), "estado-corrompido-2026-12-29-100000.json");
    }

    #[test]
    fn sem_estado_nao_ha_o_que_copiar() {
        let p = Pasta::com_estado(b"");
        fs::remove_file(p.0.join("estado.json")).unwrap();
        assert!(copiar_estado(&p.0, "2026-12-29-100000", fs::File::sync_all).is_err());
        assert!(p.arquivos().is_empty());
    }
}
