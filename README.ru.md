<p align="center">
  <a href="https://calmcode.svatic.com/ru/"><img src="calmcode/assets/calmcode.png" alt="CalmCode" width="82" height="82"></a>
</p>

<h1 align="center">CalmCode</h1>
<p align="center"><strong>Открытая среда для разработки с ИИ-агентами на Windows.</strong></p>
<p align="center">
  <strong><a href="https://github.com/svaticalm/CalmCode/releases/latest/download/CalmCode-Setup-x64.exe">Скачать для Windows x64</a></strong> ·
  <a href="https://github.com/svaticalm/CalmCode/releases/latest/download/CalmCode-Windows-x64.zip">ZIP без установки</a> ·
  <a href="https://github.com/svaticalm/CalmCode/releases/latest">Последний релиз</a>
</p>
<p align="center">
  <a href="https://calmcode.svatic.com/ru/">Сайт</a> ·
  <a href="https://calmcode.svatic.com/ru/docs/">Документация</a> ·
  <a href="#calmdev">CalmDev</a> ·
  <a href="#сборка-из-исходников">Сборка из исходников</a> ·
  <a href="https://github.com/svaticalm/CalmCode/issues">Ошибки и предложения</a>
</p>
<p align="center"><a href="README.md">English</a> · <strong>Русский</strong></p>

CalmCode связывает выбранную модель с вашим репозиторием, терминалом и инструментами MCP. Можно поручить агентам разные задачи в отдельных рабочих деревьях Git, открыть второй чат для ревью и сравнить изменения перед слиянием.

[![Проверка кода в CalmCode с деревом проектов и настройками чата](calmcode/assets/navigation-ru.png)](https://calmcode.svatic.com/ru/docs/interface/navigation/)

## Работа с агентами

| Возможность | Как это работает |
| --- | --- |
| [**Параллельная работа**](https://calmcode.svatic.com/ru/docs/interface/workspace/) | Откройте рабочее пространство через **Ctrl+Shift+J**. Запустите агентов от одного коммита в разных рабочих деревьях и сравните два решения. |
| [**Второй чат**](https://calmcode.svatic.com/ru/docs/interface/beside/) | Команда `/beside` открывает соседнюю сессию. Для каждого чата можно выбрать своего агента, модель и режим. |
| [**Контрольные точки**](https://calmcode.svatic.com/ru/docs/checkpoints/) | Перед откатом проверьте список файлов — там могут быть и ваши правки. История чата и индекс Git сохранятся. Бинарные файлы откатить нельзя. |
| [**Разрешения**](https://calmcode.svatic.com/ru/docs/permissions/) | Настройте, когда чат должен запрашивать подтверждение. До выдачи доступа можно проверить команду и пути файлов. |
| [**MCP**](https://calmcode.svatic.com/ru/docs/mcp/) · [**Навыки**](https://calmcode.svatic.com/ru/docs/skills/) | Подключайте внешние инструменты через MCP и сохраняйте повторяемые сценарии проекта в `SKILL.md`. |
| [**Локальная диктовка**](https://calmcode.svatic.com/ru/docs/interface/voice/) | Whisper определяет язык и распознаёт речь на компьютере. Текст попадает в черновик, где его можно поправить. |

## CalmDev

Команда **`/calmdev`** открывает задачи [CalmDev](https://calmdev.svatic.com/ru/) рядом с чатом. Привяжите задачу к сессии или добавьте её код в черновик. С правом записи агент может обновить задачу и отправить отчёт на проверку.

Подключите аккаунт в разделе **Настройки → Приложения**. Выберите проект в разделе **Настройки проекта → CalmDev**. Права задаются для каждой папки отдельно. [Инструкция](https://calmcode.svatic.com/ru/docs/calmdev/)

## Установка на Windows

Используйте [установщик](https://github.com/svaticalm/CalmCode/releases/latest/download/CalmCode-Setup-x64.exe) или распакуйте весь [ZIP](https://github.com/svaticalm/CalmCode/releases/latest/download/CalmCode-Windows-x64.zip) и запустите **CalmCode.exe**. У сборки нет подписи издателя. Контрольные суммы опубликованы в [SHA256SUMS.txt](https://github.com/svaticalm/CalmCode/releases/latest/download/SHA256SUMS.txt).

Подключите [провайдера моделей](https://calmcode.svatic.com/ru/docs/models/). Доступ к моделям и их стоимость зависят от провайдера. Проверить обновления можно в **Настройки → О программе**.

<details>
<summary><strong>Дополнительно · Настройка диктовки</strong></summary>

Установите Python 3.13 x64 и PowerShell 7. Для загрузки речевой модели и зависимостей выполните команду из папки установленного CalmCode.

```powershell
.\install-voice.ps1 -InstallDir $PWD.Path
```

</details>

## Сборка из исходников

**Windows x64** · Git · PowerShell 7 · Bun 1.4.4 · Rust 1.99.1 (MSVC) · Visual Studio C++ Build Tools · Windows SDK

```powershell
git clone https://github.com/svaticalm/CalmCode.git
cd CalmCode
pwsh -File .\calmcode\build.ps1
```

[Скрипт сборки](calmcode/build.ps1) выведет путь к готовой папке. Оставьте рядом с **CalmCode.exe** файлы `calmcode-cli.exe`, `calmcode-cli.version` и каталоги `bin` и `plugins`.

## Авторы и лицензия

CalmCode — независимый проект [svatic](https://github.com/svaticalm) на основе [OpenCode](https://github.com/anomalyco/opencode/tree/fc932c8cc17b4fe9120c5d5fa2b24de9ec6b6f06). Исходное уведомление об авторских правах сохранено в [лицензии MIT](LICENSE).
