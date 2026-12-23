INSERT INTO categories (slug, name, icon, accent_color, description, field_schema, is_system)
VALUES
(
    'movie',
    'Фильмы и сериалы',
    '▶',
    '#bb9af7',
    'Фильмы, сериалы, аниме и документалки',
    '[
      {"key":"year","label":"Год","type":"number","required":false,"placeholder":"2024"},
      {"key":"rating","label":"Рейтинг","type":"number","required":false,"placeholder":"8.4"},
      {"key":"genre","label":"Жанры","type":"list","required":false,"placeholder":"Sci-Fi, Thriller"},
      {"key":"director","label":"Режиссёр / шоураннер","type":"string","required":false,"placeholder":"Denis Villeneuve"},
      {"key":"where_to_watch","label":"Где смотреть","type":"string","required":false,"placeholder":"Кинопоиск / Netflix / TorrServer"}
    ]'::jsonb,
    TRUE
),
(
    'place',
    'Места',
    '◈',
    '#73daca',
    'Кафе, рестораны, бары, локации и маршруты',
    '[
      {"key":"city","label":"Город","type":"string","required":false,"placeholder":"Москва"},
      {"key":"address","label":"Адрес","type":"string","required":false,"placeholder":"ул. Покровка, 17"},
      {"key":"place_type","label":"Тип заведения","type":"string","required":false,"placeholder":"Кофейня / Бар / Парк"},
      {"key":"coordinates","label":"Координаты","type":"string","required":false,"placeholder":"55.7558, 37.6173"},
      {"key":"working_hours","label":"Часы работы","type":"string","required":false,"placeholder":"09:00–23:00"},
      {"key":"map_url","label":"Ссылка на карту","type":"url","required":false,"placeholder":"https://yandex.ru/maps/..."}
    ]'::jsonb,
    TRUE
),
(
    'product',
    'Покупки / вишлист',
    '¤',
    '#e0af68',
    'Гаджеты, вещи, подарки и списки покупок',
    '[
      {"key":"price","label":"Цена","type":"string","required":false,"placeholder":"12 990 ₽"},
      {"key":"store","label":"Магазин","type":"string","required":false,"placeholder":"Ozon / DNS / Amazon"},
      {"key":"buy_status","label":"Статус покупки","type":"string","required":false,"placeholder":"купить позже / куплено"},
      {"key":"shop_url","label":"Ссылка на магазин","type":"url","required":false,"placeholder":"https://..."}
    ]'::jsonb,
    TRUE
),
(
    'recipe',
    'Рецепты',
    '♨',
    '#ff9e64',
    'Рецепты блюд, напитков и соусов',
    '[
      {"key":"prep_time","label":"Время приготовления","type":"string","required":false,"placeholder":"30 мин"},
      {"key":"servings","label":"Порций","type":"number","required":false,"placeholder":"2"},
      {"key":"ingredients","label":"Ингредиенты","type":"list","required":false,"placeholder":"Паста 200г, сыр 100г"},
      {"key":"steps","label":"Шаги приготовления","type":"list","required":false,"placeholder":"1. Отварить пасту"}
    ]'::jsonb,
    TRUE
),
(
    'knowledge',
    'Книги, статьи, инструменты',
    '§',
    '#7dcfff',
    'Книги, статьи, библиотеки, утилиты и сервисы',
    '[
      {"key":"author","label":"Автор / разработчик","type":"string","required":false,"placeholder":"Martin Kleppmann"},
      {"key":"kind","label":"Формат","type":"string","required":false,"placeholder":"Книга / Статья / Инструмент"},
      {"key":"year","label":"Год","type":"number","required":false,"placeholder":"2025"},
      {"key":"key_takeaways","label":"Ключевые тезисы","type":"list","required":false,"placeholder":"Главная идея"}
    ]'::jsonb,
    TRUE
);
