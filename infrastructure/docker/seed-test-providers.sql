-- Seed test providers for end-to-end testing
-- These use free public APIs that don't require authentication

-- 1. RandomUser API - Simulates identity verification
INSERT INTO public.provider_catalog (
  code,
  name,
  category,
  description,
  is_active,
  api_config,
  credential_schema,
  created_at,
  updated_at
) VALUES (
  'randomuser',
  'RandomUser (Test)',
  'identity',
  'Free random user generator API for testing identity verification flows. Returns mock user data including name, address, email, phone.',
  true,
  '{
    "baseUrl": "https://randomuser.me/api",
    "auth": {
      "type": "none"
    },
    "timeout": 10000,
    "retry": {
      "maxAttempts": 3,
      "delayMs": 500,
      "backoffMultiplier": 2
    },
    "checkTypes": {
      "identity_lookup": {
        "method": "GET",
        "path": "/",
        "queryTemplate": {
          "seed": "{{ssn}}",
          "results": "1",
          "nat": "us"
        },
        "responsePath": "results[0]",
        "fieldMappings": [
          {"source": "name.first", "target": "firstName"},
          {"source": "name.last", "target": "lastName"},
          {"source": "email", "target": "email"},
          {"source": "phone", "target": "phone"},
          {"source": "location.street.name", "target": "streetName"},
          {"source": "location.city", "target": "city"},
          {"source": "location.state", "target": "state"},
          {"source": "location.postcode", "target": "zipCode"},
          {"source": "dob.age", "target": "age"},
          {"source": "id.value", "target": "idNumber"},
          {"source": "login.uuid", "target": "uuid"}
        ]
      },
      "address_verification": {
        "method": "GET",
        "path": "/",
        "queryTemplate": {
          "seed": "{{zipCode}}",
          "results": "1",
          "nat": "us"
        },
        "responsePath": "results[0]",
        "fieldMappings": [
          {"source": "location.street.number", "target": "streetNumber"},
          {"source": "location.street.name", "target": "streetName"},
          {"source": "location.city", "target": "city"},
          {"source": "location.state", "target": "state"},
          {"source": "location.postcode", "target": "zipCode"},
          {"source": "location.coordinates.latitude", "target": "latitude"},
          {"source": "location.coordinates.longitude", "target": "longitude"},
          {"source": "location.timezone.offset", "target": "timezoneOffset"}
        ]
      }
    }
  }'::jsonb,
  '{}'::jsonb,
  NOW(),
  NOW()
)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  api_config = EXCLUDED.api_config,
  updated_at = NOW();

-- Add check types for RandomUser (with sample_response for testing)
INSERT INTO public.provider_check_types (
  provider_id,
  code,
  name,
  description,
  is_active,
  rule_fields,
  sample_response,
  created_at,
  updated_at
)
SELECT
  p.id,
  v.code,
  v.name,
  v.description,
  true,
  v.rule_fields::jsonb,
  v.sample_response::jsonb,
  NOW(),
  NOW()
FROM public.provider_catalog p
CROSS JOIN (VALUES
  ('identity_lookup', 'Identity Lookup', 'Look up identity information based on a seed value (simulates SSN lookup)',
   '[{"path": "firstName", "label": "First Name", "type": "string"},{"path": "lastName", "label": "Last Name", "type": "string"},{"path": "email", "label": "Email Address", "type": "string"},{"path": "phone", "label": "Phone Number", "type": "string"},{"path": "city", "label": "City", "type": "string"},{"path": "state", "label": "State", "type": "string"},{"path": "zipCode", "label": "ZIP Code", "type": "string"},{"path": "age", "label": "Age", "type": "number"},{"path": "idNumber", "label": "ID Number", "type": "string"}]',
   '{"firstName": "John", "lastName": "Doe", "email": "john.doe@example.com", "phone": "(555) 123-4567", "city": "Austin", "state": "Texas", "zipCode": "78701", "age": 35, "idNumber": "ABC123456"}'),
  ('address_verification', 'Address Verification', 'Verify address details using ZIP code seed',
   '[{"path": "streetNumber", "label": "Street Number", "type": "number"},{"path": "streetName", "label": "Street Name", "type": "string"},{"path": "city", "label": "City", "type": "string"},{"path": "state", "label": "State", "type": "string"},{"path": "zipCode", "label": "ZIP Code", "type": "string"},{"path": "latitude", "label": "Latitude", "type": "number"},{"path": "longitude", "label": "Longitude", "type": "number"}]',
   '{"streetNumber": 123, "streetName": "Main Street", "city": "Austin", "state": "Texas", "zipCode": "78701", "latitude": 30.2672, "longitude": -97.7431}')
) AS v(code, name, description, rule_fields, sample_response)
WHERE p.code = 'randomuser'
ON CONFLICT (provider_id, code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  rule_fields = EXCLUDED.rule_fields,
  sample_response = EXCLUDED.sample_response,
  updated_at = NOW();


-- 2. DummyJSON API - Simulates user/auth verification with authentication
INSERT INTO public.provider_catalog (
  code,
  name,
  category,
  description,
  is_active,
  api_config,
  credential_schema,
  created_at,
  updated_at
) VALUES (
  'dummyjson',
  'DummyJSON (Test)',
  'identity',
  'Free fake REST API for testing. Provides users, products, auth endpoints. Supports authentication.',
  true,
  '{
    "baseUrl": "https://dummyjson.com",
    "auth": {
      "type": "bearer",
      "location": "header",
      "keyName": "Authorization",
      "valueTemplate": "Bearer {{apiKey}}"
    },
    "timeout": 10000,
    "retry": {
      "maxAttempts": 3,
      "delayMs": 500,
      "backoffMultiplier": 2
    },
    "checkTypes": {
      "user_lookup": {
        "method": "GET",
        "path": "/users/{{userId}}",
        "fieldMappings": [
          {"source": "id", "target": "userId"},
          {"source": "firstName", "target": "firstName"},
          {"source": "lastName", "target": "lastName"},
          {"source": "email", "target": "email"},
          {"source": "phone", "target": "phone"},
          {"source": "age", "target": "age"},
          {"source": "address.city", "target": "city"},
          {"source": "address.state", "target": "state"},
          {"source": "address.postalCode", "target": "zipCode"},
          {"source": "company.name", "target": "employer"},
          {"source": "company.title", "target": "jobTitle"}
        ]
      },
      "user_search": {
        "method": "GET",
        "path": "/users/search",
        "queryTemplate": {
          "q": "{{searchTerm}}"
        },
        "responsePath": "users[0]",
        "fieldMappings": [
          {"source": "id", "target": "userId"},
          {"source": "firstName", "target": "firstName"},
          {"source": "lastName", "target": "lastName"},
          {"source": "email", "target": "email"},
          {"source": "age", "target": "age"}
        ]
      },
      "auth_check": {
        "method": "POST",
        "path": "/auth/login",
        "bodyTemplate": {
          "username": "{{username}}",
          "password": "{{password}}"
        },
        "fieldMappings": [
          {"source": "id", "target": "userId"},
          {"source": "username", "target": "username"},
          {"source": "email", "target": "email"},
          {"source": "firstName", "target": "firstName"},
          {"source": "token", "target": "authToken"}
        ],
        "successPath": "token"
      }
    }
  }'::jsonb,
  '{"fields": [{"key": "apiKey", "label": "API Key (Optional)", "type": "password", "required": false}]}'::jsonb,
  NOW(),
  NOW()
)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  api_config = EXCLUDED.api_config,
  credential_schema = EXCLUDED.credential_schema,
  updated_at = NOW();

-- Add check types for DummyJSON (with sample_response for testing)
INSERT INTO public.provider_check_types (
  provider_id,
  code,
  name,
  description,
  is_active,
  rule_fields,
  sample_response,
  created_at,
  updated_at
)
SELECT
  p.id,
  v.code,
  v.name,
  v.description,
  true,
  v.rule_fields::jsonb,
  v.sample_response::jsonb,
  NOW(),
  NOW()
FROM public.provider_catalog p
CROSS JOIN (VALUES
  ('user_lookup', 'User Lookup', 'Look up user by ID - returns comprehensive profile data',
   '[{"path": "userId", "label": "User ID", "type": "number"},{"path": "firstName", "label": "First Name", "type": "string"},{"path": "lastName", "label": "Last Name", "type": "string"},{"path": "email", "label": "Email", "type": "string"},{"path": "phone", "label": "Phone", "type": "string"},{"path": "age", "label": "Age", "type": "number"},{"path": "city", "label": "City", "type": "string"},{"path": "state", "label": "State", "type": "string"},{"path": "zipCode", "label": "ZIP Code", "type": "string"},{"path": "employer", "label": "Employer", "type": "string"},{"path": "jobTitle", "label": "Job Title", "type": "string"}]',
   '{"userId": 1, "firstName": "Emily", "lastName": "Johnson", "email": "emily.johnson@example.com", "phone": "+1-555-0123", "age": 28, "city": "Phoenix", "state": "Arizona", "zipCode": "85001", "employer": "TechCorp Inc.", "jobTitle": "Software Engineer"}'),
  ('user_search', 'User Search', 'Search for users by name or other criteria',
   '[{"path": "userId", "label": "User ID", "type": "number"},{"path": "firstName", "label": "First Name", "type": "string"},{"path": "lastName", "label": "Last Name", "type": "string"},{"path": "email", "label": "Email", "type": "string"},{"path": "age", "label": "Age", "type": "number"}]',
   '{"userId": 1, "firstName": "Emily", "lastName": "Johnson", "email": "emily.johnson@example.com", "age": 28}'),
  ('auth_check', 'Authentication Check', 'Verify user credentials and get auth token',
   '[{"path": "userId", "label": "User ID", "type": "number"},{"path": "username", "label": "Username", "type": "string"},{"path": "email", "label": "Email", "type": "string"},{"path": "authToken", "label": "Auth Token", "type": "string"}]',
   '{"userId": 1, "username": "emilys", "email": "emily.johnson@example.com", "authToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test"}')
) AS v(code, name, description, rule_fields, sample_response)
WHERE p.code = 'dummyjson'
ON CONFLICT (provider_id, code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  rule_fields = EXCLUDED.rule_fields,
  sample_response = EXCLUDED.sample_response,
  updated_at = NOW();


-- 3. JSONPlaceholder - Simple test API
INSERT INTO public.provider_catalog (
  code,
  name,
  category,
  description,
  is_active,
  api_config,
  credential_schema,
  created_at,
  updated_at
) VALUES (
  'jsonplaceholder',
  'JSONPlaceholder (Test)',
  'custom',
  'Free fake REST API for testing. Provides posts, comments, users, todos. No authentication required.',
  true,
  '{
    "baseUrl": "https://jsonplaceholder.typicode.com",
    "auth": {
      "type": "none"
    },
    "timeout": 10000,
    "retry": {
      "maxAttempts": 3,
      "delayMs": 500,
      "backoffMultiplier": 2
    },
    "checkTypes": {
      "user_data": {
        "method": "GET",
        "path": "/users/{{userId}}",
        "fieldMappings": [
          {"source": "id", "target": "userId"},
          {"source": "name", "target": "fullName"},
          {"source": "username", "target": "username"},
          {"source": "email", "target": "email"},
          {"source": "phone", "target": "phone"},
          {"source": "website", "target": "website"},
          {"source": "company.name", "target": "companyName"},
          {"source": "address.city", "target": "city"},
          {"source": "address.zipcode", "target": "zipCode"}
        ]
      },
      "posts_check": {
        "method": "GET",
        "path": "/posts",
        "queryTemplate": {
          "userId": "{{userId}}"
        },
        "fieldMappings": [
          {"source": "length", "target": "postCount", "transform": "arrayLength"}
        ]
      }
    }
  }'::jsonb,
  '{}'::jsonb,
  NOW(),
  NOW()
)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  api_config = EXCLUDED.api_config,
  updated_at = NOW();

-- Add check types for JSONPlaceholder (with sample_response for testing)
INSERT INTO public.provider_check_types (
  provider_id,
  code,
  name,
  description,
  is_active,
  rule_fields,
  sample_response,
  created_at,
  updated_at
)
SELECT
  p.id,
  v.code,
  v.name,
  v.description,
  true,
  v.rule_fields::jsonb,
  v.sample_response::jsonb,
  NOW(),
  NOW()
FROM public.provider_catalog p
CROSS JOIN (VALUES
  ('user_data', 'User Data Check', 'Retrieve user profile information',
   '[{"path": "userId", "label": "User ID", "type": "number"},{"path": "fullName", "label": "Full Name", "type": "string"},{"path": "username", "label": "Username", "type": "string"},{"path": "email", "label": "Email", "type": "string"},{"path": "phone", "label": "Phone", "type": "string"},{"path": "website", "label": "Website", "type": "string"},{"path": "companyName", "label": "Company Name", "type": "string"},{"path": "city", "label": "City", "type": "string"},{"path": "zipCode", "label": "ZIP Code", "type": "string"}]',
   '{"userId": 1, "fullName": "Leanne Graham", "username": "Bret", "email": "sincere@april.biz", "phone": "1-770-736-8031 x56442", "website": "hildegard.org", "companyName": "Romaguera-Crona", "city": "Gwenborough", "zipCode": "92998-3874"}'),
  ('posts_check', 'Posts Activity Check', 'Check number of posts by user',
   '[{"path": "postCount", "label": "Post Count", "type": "number"}]',
   '{"postCount": 10}')
) AS v(code, name, description, rule_fields, sample_response)
WHERE p.code = 'jsonplaceholder'
ON CONFLICT (provider_id, code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  rule_fields = EXCLUDED.rule_fields,
  sample_response = EXCLUDED.sample_response,
  updated_at = NOW();


-- 4. Open Library API - Book/Author verification (can simulate alternative data)
INSERT INTO public.provider_catalog (
  code,
  name,
  category,
  description,
  is_active,
  api_config,
  credential_schema,
  created_at,
  updated_at
) VALUES (
  'openlibrary',
  'Open Library (Test)',
  'custom',
  'Free open API for book and author data. Can be used to test alternative data verification flows.',
  true,
  '{
    "baseUrl": "https://openlibrary.org",
    "auth": {
      "type": "none"
    },
    "timeout": 15000,
    "retry": {
      "maxAttempts": 3,
      "delayMs": 1000,
      "backoffMultiplier": 2
    },
    "checkTypes": {
      "author_search": {
        "method": "GET",
        "path": "/search/authors.json",
        "queryTemplate": {
          "q": "{{authorName}}"
        },
        "responsePath": "docs[0]",
        "fieldMappings": [
          {"source": "key", "target": "authorKey"},
          {"source": "name", "target": "authorName"},
          {"source": "birth_date", "target": "birthDate"},
          {"source": "work_count", "target": "workCount"},
          {"source": "top_work", "target": "topWork"}
        ]
      },
      "book_search": {
        "method": "GET",
        "path": "/search.json",
        "queryTemplate": {
          "title": "{{bookTitle}}",
          "limit": "1"
        },
        "responsePath": "docs[0]",
        "fieldMappings": [
          {"source": "key", "target": "bookKey"},
          {"source": "title", "target": "title"},
          {"source": "author_name[0]", "target": "authorName"},
          {"source": "first_publish_year", "target": "publishYear"},
          {"source": "isbn[0]", "target": "isbn"}
        ]
      }
    }
  }'::jsonb,
  '{}'::jsonb,
  NOW(),
  NOW()
)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  api_config = EXCLUDED.api_config,
  updated_at = NOW();

-- Add check types for Open Library (with sample_response for testing)
INSERT INTO public.provider_check_types (
  provider_id,
  code,
  name,
  description,
  is_active,
  rule_fields,
  sample_response,
  created_at,
  updated_at
)
SELECT
  p.id,
  v.code,
  v.name,
  v.description,
  true,
  v.rule_fields::jsonb,
  v.sample_response::jsonb,
  NOW(),
  NOW()
FROM public.provider_catalog p
CROSS JOIN (VALUES
  ('author_search', 'Author Search', 'Search for author information',
   '[{"path": "authorKey", "label": "Author Key", "type": "string"},{"path": "authorName", "label": "Author Name", "type": "string"},{"path": "birthDate", "label": "Birth Date", "type": "string"},{"path": "workCount", "label": "Work Count", "type": "number"},{"path": "topWork", "label": "Top Work", "type": "string"}]',
   '{"authorKey": "/authors/OL26320A", "authorName": "J.K. Rowling", "birthDate": "July 31, 1965", "workCount": 125, "topWork": "Harry Potter and the Sorcerer''s Stone"}'),
  ('book_search', 'Book Search', 'Search for book information by title',
   '[{"path": "bookKey", "label": "Book Key", "type": "string"},{"path": "title", "label": "Title", "type": "string"},{"path": "authorName", "label": "Author Name", "type": "string"},{"path": "publishYear", "label": "Publish Year", "type": "number"},{"path": "isbn", "label": "ISBN", "type": "string"}]',
   '{"bookKey": "/works/OL82563W", "title": "The Great Gatsby", "authorName": "F. Scott Fitzgerald", "publishYear": 1925, "isbn": "9780743273565"}')
) AS v(code, name, description, rule_fields, sample_response)
WHERE p.code = 'openlibrary'
ON CONFLICT (provider_id, code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  rule_fields = EXCLUDED.rule_fields,
  sample_response = EXCLUDED.sample_response,
  updated_at = NOW();


-- Show what was added
SELECT code, name, category, is_active FROM public.provider_catalog ORDER BY code;
SELECT p.code as provider, ct.code, ct.name FROM public.provider_check_types ct JOIN public.provider_catalog p ON ct.provider_id = p.id ORDER BY p.code, ct.code;
