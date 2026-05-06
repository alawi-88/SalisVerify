# @salis/embed-sdk

Salis Apply Embed SDK - Embed verification forms as modal overlays on your website.

## Installation

### Via CDN (Recommended for quick integration)

```html
<script src="https://app.salis.io/sdk/salis-apply.js"></script>
```

### Via npm

```bash
npm install @salis/embed-sdk
```

## Usage

### Basic Usage

```html
<script src="https://app.salis.io/sdk/salis-apply.js"></script>
<script>
  const apply = new SalisApply({
    slug: 'kyb-verification',
    theme: 'dark',
    onComplete: function(result) {
      console.log('Decision:', result.decision);
      // result.decision: 'verified' | 'denied' | 'review'
    },
    onError: function(error) {
      console.error('Error:', error.message);
    }
  });

  document.getElementById('verify-btn').addEventListener('click', function() {
    apply.open();
  });
</script>

<button id="verify-btn">Start Verification</button>
```

### ES Module Usage

```javascript
import { SalisApply } from '@salis/embed-sdk';

const apply = new SalisApply({
  slug: 'kyb-verification',
  theme: 'dark',
  onComplete: (result) => {
    console.log('Decision:', result.decision);
  }
});

// Open the modal
apply.open();

// Close programmatically
apply.close();
```

## Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `slug` | `string` | **required** | The form flow slug to load |
| `baseUrl` | `string` | Current origin | Base URL of the Salis platform |
| `theme` | `'light' \| 'dark' \| 'auto'` | `'dark'` | Theme for the form |
| `customCss` | `string` | - | Custom CSS to inject into the modal container |
| `onComplete` | `function` | - | Callback when form submission is completed |
| `onError` | `function` | - | Callback when an error occurs |
| `onOpen` | `function` | - | Callback when the modal is opened |
| `onClose` | `function` | - | Callback when the modal is closed |
| `onSectionSubmit` | `function` | - | Callback when a section is submitted |
| `autoClose` | `boolean` | `false` | Close the modal automatically on completion |
| `autoCloseDelay` | `number` | `2000` | Delay in ms before auto-closing |
| `zIndex` | `number` | `10000` | Z-index for the modal overlay |

## Callbacks

### onComplete

```javascript
onComplete: (result) => {
  console.log(result.decision);      // 'verified' | 'denied' | 'review'
  console.log(result.message);       // Message from form flow settings
  console.log(result.submissionId);  // Submission ID for reference
  console.log(result.verificationIds); // Array of workflow execution IDs
}
```

### onError

```javascript
onError: (error) => {
  console.log(error.code);    // Error code
  console.log(error.message); // Human-readable message
  console.log(error.details); // Additional details (optional)
}
```

## Methods

### `open()`

Opens the modal with the form.

```javascript
apply.open();
```

### `close()`

Closes the modal.

```javascript
apply.close();
```

### `isModalOpen()`

Returns whether the modal is currently open.

```javascript
if (apply.isModalOpen()) {
  console.log('Modal is open');
}
```

### `getFormUrl()`

Returns the URL of the form (for debugging or direct linking).

```javascript
console.log(apply.getFormUrl());
// https://app.salis.io/f/kyb-verification?embed=true&theme=dark
```

### `destroy()`

Destroys the instance and cleans up resources.

```javascript
apply.destroy();
```

## Styling

### Custom CSS

You can inject custom CSS to style the modal container:

```javascript
const apply = new SalisApply({
  slug: 'kyb-verification',
  customCss: `
    #salis-apply-container {
      max-width: 800px;
      border-radius: 24px;
    }
    #salis-apply-overlay {
      background: rgba(0, 0, 0, 0.9);
    }
  `
});
```

### Z-Index

If the modal appears behind other elements, adjust the z-index:

```javascript
const apply = new SalisApply({
  slug: 'kyb-verification',
  zIndex: 99999
});
```

## Browser Support

- Chrome 60+
- Firefox 55+
- Safari 12+
- Edge 79+

## License

MIT
