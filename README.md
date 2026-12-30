# AM Temperamentum

Геометрический гротеск с поправкой на глаз — для светлого текста на тёмном экране. Кириллица, латиница и греческий; переменный шрифт с осью веса 300–800.

## Что в репозитории

| Путь | Что там |
|---|---|
| [`website/`](website/) | страница шрифта: HTML, CSS и JavaScript без сборки |
| [`OFL.txt`](OFL.txt) | лицензия шрифта |

## Как клонировать

Файлы шрифтов (`.ttf`, `.otf`, `.woff2`) и архивы хранятся в [Git LFS](https://git-lfs.com). Перед клонированием его нужно установить один раз:

```sh
git lfs install
git clone https://github.com/Ars-Mond/AMTemperamentum.git
```

Исключение — веб-шрифт в `website/fonts/`: он лежит в обычном Git, чтобы сайт работал на любом статическом хостинге.

## Лицензия

Шрифт распространяется по [SIL Open Font License 1.1](OFL.txt). Библиотека Anime.js в `website/js/vendor/` — по [лицензии MIT](website/js/vendor/anime.LICENSE.md).
