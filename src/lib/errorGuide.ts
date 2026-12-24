export type ErrorActionKind = 'providers' | 'reload-env' | 'retry' | 'none';

export interface BilingualErrorGuide {
  code: string;
  rawMessage: string;
  titleEn: string;
  titleAr: string;
  causeEn: string;
  causeAr: string;
  stepsEn: string[];
  stepsAr: string[];
  actionKind: ErrorActionKind;
}

export function diagnoseError(rawInput: unknown): BilingualErrorGuide {
  const rawMessage =
    rawInput instanceof Error
      ? rawInput.message
      : typeof rawInput === 'string'
      ? rawInput
      : String(rawInput ?? 'Unknown error');
  const lower = rawMessage.toLowerCase();

  // 401 Invalid API Key
  if (lower.includes('401') || lower.includes('api key not valid') || lower.includes('invalid api key') || lower.includes('unauthorized')) {
    return {
      code: 'AUTH_401',
      rawMessage,
      titleEn: 'API Key Rejected (401)',
      titleAr: 'مفتاح الـ API غير صالح (401)',
      causeEn: 'The provider rejected your API key because it is invalid, incomplete, or has extra spaces/quotes.',
      causeAr: 'المنصة رفضت مفتاح الـ API لأنه غير صحيح أو ناقص أو فيه مسافات/علامات تنصيص زيادة.',
      stepsEn: [
        'Open Providers and check which provider failed.',
        'Generate a fresh key from the provider dashboard (without spaces).',
        'Update the secret in Settings > Secrets (or your local .env file on desktop), then click Reload .env.',
      ],
      stepsAr: [
        'افتح صفحة Providers وشوف أنهي منصة رجّعت الخطأ.',
        'اعمل مفتاح جديد من موقع المنصة وتأكد مفيش مسافات زيادة.',
        'حدّث المفتاح في Settings > Secrets (أو ملف .env على الكمبيوتر)، واضغط Reload .env.',
      ],
      actionKind: 'providers',
    };
  }

  // 403 Forbidden / Expired / Authorization failed
  if (lower.includes('403') || lower.includes('authorization failed') || lower.includes('forbidden')) {
    return {
      code: 'AUTH_403',
      rawMessage,
      titleEn: 'Access Denied by Provider (403)',
      titleAr: 'تم رفض الصلاحية من المنصة (403)',
      causeEn: 'Your API key does not have permission for this model, was revoked, or expired.',
      causeAr: 'مفتاح الـ API معندوش صلاحية للموديل ده، أو اتلغى، أو صلاحيته انتهت.',
      stepsEn: [
        'Revoke/regenerate a new API key from the provider dashboard (e.g. build.nvidia.com).',
        'Replace the old key in Settings > Secrets or desktop .env.',
        'Turn Smart Auto-Select ON in Providers so working keys automatically take over.',
      ],
      stepsAr: [
        'اعمل مفتاح API جديد من لوحة تحكم المنصة (زي build.nvidia.com).',
        'بدّل المفتاح القديم في Settings > Secrets أو ملف .env على الجهاز.',
        'خلّي Smart Auto-Select شغال في Providers عشان الموديلات الشغالة تحوّل تلقائي.',
      ],
      actionKind: 'providers',
    };
  }

  // 429 Rate Limit / Quota
  if (lower.includes('429') || lower.includes('rate limit') || lower.includes('quota') || lower.includes('exceeded')) {
    return {
      code: 'RATE_429',
      rawMessage,
      titleEn: 'Rate Limit or Quota Reached (429)',
      titleAr: 'تم الوصول لحد الاستخدام (429)',
      causeEn: 'Too many requests were sent in a short time, or the free tier quota for this model is temporarily exhausted.',
      causeAr: 'اتبعَتت طلبات كتير في وقت قصير، أو حصة الموديل المجانية خلصت مؤقتاً.',
      stepsEn: [
        'Wait 15–30 seconds and retry.',
        'Keep Smart Auto-Select ON so OpenAgent automatically switches to another configured provider.',
        'Add another free provider key (Groq or OpenRouter) in Providers for instant backup.',
      ],
      stepsAr: [
        'استنى ١٥–٣٠ ثانية وجرّب تاني.',
        'سيب Smart Auto-Select شغال عشان OpenAgent يحوّل تلقائي لمنصة تانية.',
        'ضيف مفتاح مجاني إضافي (زي Groq أو OpenRouter) في Providers كاحتياطي سريع.',
      ],
      actionKind: 'providers',
    };
  }

  // 404 Model Not Found / Unavailable for Free
  if (lower.includes('404') || lower.includes('does not exist') || lower.includes('unavailable for free') || lower.includes('no longer available')) {
    return {
      code: 'MODEL_404',
      rawMessage,
      titleEn: 'Model Unavailable or Deprecated (404)',
      titleAr: 'الموديل غير متاح أو تم إيقافه (404)',
      causeEn: 'This model ID was renamed, retired, or moved off the free tier by its provider.',
      causeAr: 'اسم الموديل ده اتغيّر أو اتوقف أو بقى مدفوع عند المنصة.',
      stepsEn: [
        'Open Providers and select a current live model (e.g. GPT-OSS 120B, Nemotron 3.5 Lightning, or Gemini 3.5 Flash).',
        'Enable Smart Auto-Select so requests automatically fall back to live working models.',
        'Retry your request after switching.',
      ],
      stepsAr: [
        'افتح Providers واختار موديل شغال حالياً (زي GPT-OSS 120B أو Nemotron 3.5 Lightning أو Gemini 3.5 Flash).',
        'فعّل Smart Auto-Select عشان يختار الموديلات الشغالة لوحده.',
        'أعد المحاولة بعد اختيار الموديل.',
      ],
      actionKind: 'providers',
    };
  }

  // Missing API Key
  if (lower.includes('not configured') || lower.includes('api_key') && lower.includes('missing')) {
    return {
      code: 'KEY_MISSING',
      rawMessage,
      titleEn: 'API Key Not Configured',
      titleAr: 'مفتاح الـ API غير مضاف',
      causeEn: 'None of the selected AI provider keys are currently set on the server or in your local .env file.',
      causeAr: 'مفيش مفتاح API مضاف حالياً للمنصة المختارة على السيرفر أو في ملف .env.',
      stepsEn: [
        'Open Providers to view the exact secret name (GEMINI_API_KEY, GROQ_API_KEY, NVIDIA_API_KEY, or OPENROUTER_API_KEY).',
        'Add at least one free key in Settings > Secrets or desktop .env.',
        'Click Reload .env and retry.',
      ],
      stepsAr: [
        'افتح Providers وشوف اسم المفتاح المطلوب (GEMINI_API_KEY أو GROQ_API_KEY أو NVIDIA_API_KEY أو OPENROUTER_API_KEY).',
        'ضيف مفتاح واحد مجاني على الأقل في Settings > Secrets أو ملف .env.',
        'اضغط Reload .env وجرّب تاني.',
      ],
      actionKind: 'providers',
    };
  }

  // Desktop Bridge Offline
  if (lower.includes('bridge') || lower.includes('127.0.0.1:4747') || lower.includes('local pc')) {
    return {
      code: 'BRIDGE_OFFLINE',
      rawMessage,
      titleEn: 'Local Desktop Bridge Is Offline',
      titleAr: 'جسر التحكم في الكمبيوتر غير متصل',
      causeEn: 'The web preview cannot move your real Windows mouse, open apps, or paint in MS Paint unless OpenAgent Desktop is running.',
      causeAr: 'نسخة المتصفح مش بتقدر تحرّك ماوس الويندوز أو تفتح البرامج الحقيقية إلا لما يكون برنامج OpenAgent Desktop شغال.',
      stepsEn: [
        'Launch the latest OpenAgent-Windows.exe on your PC (the bridge starts automatically on port 4747).',
        'Wait 2 seconds until the status shows "PC bridge ready".',
        'You can still use Auto Draw, Auto Video Editor, and CAD downloads right inside the web app.',
      ],
      stepsAr: [
        'شغّل أحدث نسخة من OpenAgent-Windows.exe على جهازك (الجسر بيشتغل تلقائي على بورت 4747).',
        'استنى ثانيتين لحد ما يظهر "PC bridge ready".',
        'لسه تقدر تستخدم الرسم والمونتاج وملفات الـ CAD وتحفظهم عادي جوه التطبيق.',
      ],
      actionKind: 'retry',
    };
  }

  // Window not found
  if (lower.includes('window') && lower.includes('not found')) {
    return {
      code: 'WINDOW_MISSING',
      rawMessage,
      titleEn: 'Target Window Not Found',
      titleAr: 'النافذة المطلوبة غير مفتوحة',
      causeEn: 'The desktop app you tried to control (such as Paint, CapCut, or AutoCAD) is not open or minimized.',
      causeAr: 'البرنامج اللي بتحاول تتحكم فيه (زي Paint أو CapCut أو AutoCAD) مش مفتوح حالياً.',
      stepsEn: [
        'Open the target application on your computer first.',
        'Make sure it is visible on screen (not minimized to tray).',
        'Run the Skydive action again.',
      ],
      stepsAr: [
        'افتح البرنامج المطلوب على جهازك الأول.',
        'تأكد إنه ظاهر على الشاشة ومش مقفول أو مصغّر في الخلفية.',
        'أعد تشغيل خطوة Skydive تاني.',
      ],
      actionKind: 'retry',
    };
  }

  // Invalid JSON / empty model output
  if (lower.includes('json') || lower.includes('did not return valid') || lower.includes('no strokes') || lower.includes('no entities')) {
    return {
      code: 'PARSE_EMPTY',
      rawMessage,
      titleEn: 'Incomplete AI Output',
      titleAr: 'الرد من الموديل غير مكتمل',
      causeEn: 'The model returned malformed or incomplete structured data for this drawing, CAD file, or edit plan.',
      causeAr: 'الموديل رجّع بيانات ناقصة أو بصيغة غير صحيحة للرسم أو ملف الـ CAD أو المونتاج.',
      stepsEn: [
        'Retry once — sometimes reasoning models truncate long outputs.',
        'Make the prompt shorter and more specific (include dimensions for CAD or clip times for editing).',
        'Switch to a stronger coding model (e.g. GPT-OSS 120B or Gemini 3.5 Flash) in Providers.',
      ],
      stepsAr: [
        'اضغط Retry وجرّب مرة تانية — أحياناً الموديل بيقطع الرد الطويل.',
        'خلّي الطلب أقصر وأوضح (زي كتابة المقاسات للـ CAD أو الثواني للمونتاج).',
        'جرّب موديل أقوى زي GPT-OSS 120B أو Gemini 3.5 Flash من صفحة Providers.',
      ],
      actionKind: 'retry',
    };
  }

  // Network / fetch failure
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('econnrefused') || lower.includes('timeout') || lower.includes('aborted')) {
    return {
      code: 'NETWORK',
      rawMessage,
      titleEn: 'Connection Interrupted',
      titleAr: 'انقطع الاتصال بالخادم',
      causeEn: 'The browser lost connection to the local OpenAgent server or the AI provider timed out.',
      causeAr: 'الاتصال بسيرفر OpenAgent اتقطع أو الموديل أخد وقت أطول من المسموح.',
      stepsEn: [
        'Check your internet connection and verify the server is running.',
        'Retry your request.',
        'If using large CAD/video plans, break the task into smaller steps.',
      ],
      stepsAr: [
        'تأكد من اتصال الإنترنت وإن التطبيق شغال.',
        'اضغط Retry وأعد المحاولة.',
        'لو المشروع كبير (CAD أو مونتاج)، قسّمه لخطوات أصغر.',
      ],
      actionKind: 'retry',
    };
  }

  // Browser MediaRecorder / Export failure
  if (lower.includes('mediarecorder') || lower.includes('export') || lower.includes('mime')) {
    return {
      code: 'EXPORT_FAIL',
      rawMessage,
      titleEn: 'Video Export Not Supported Here',
      titleAr: 'تصدير الفيديو غير مدعوم في المتصفح ده',
      causeEn: 'Your browser does not support recording this video codec directly from the canvas.',
      causeAr: 'المتصفح الحالي مش بيدعم تسجيل صيغة الفيديو دي مباشرة من الشاشة.',
      stepsEn: [
        'Try Chrome, Edge, or the OpenAgent Windows Desktop app for WebM recording.',
        'Alternatively, export the Pro FFmpeg / Remotion render script from the Montage panel.',
      ],
      stepsAr: [
        'جرّب Chrome أو Edge أو برنامج OpenAgent Desktop على ويندوز.',
        'أو صدّر سكريبت FFmpeg / Remotion من لوحة المونتاج الاحترافي.',
      ],
      actionKind: 'none',
    };
  }

  // Generic 500/502/503 server error
  if (lower.includes('500') || lower.includes('502') || lower.includes('503') || lower.includes('high demand')) {
    return {
      code: 'SERVER_5XX',
      rawMessage,
      titleEn: 'Provider Temporarily Busy',
      titleAr: 'المنصة مشغولة مؤقتاً',
      causeEn: 'The AI provider returned a temporary server error or is under high load.',
      causeAr: 'سيرفر المنصة عليه ضغط أو حصل خطأ مؤقت عندهم.',
      stepsEn: [
        'Wait a few seconds and click Retry.',
        'Keep Smart Auto-Select ON so another provider responds automatically.',
      ],
      stepsAr: [
        'استنى ثواني واضغط Retry.',
        'سيب Smart Auto-Select شغال عشان يحوّل تلقائي لمنصة تانية.',
      ],
      actionKind: 'retry',
    };
  }

  // Default fallback with helpful bilingual guide
  return {
    code: 'GENERAL',
    rawMessage,
    titleEn: 'Something Went Wrong',
    titleAr: 'حصل خطأ أثناء التنفيذ',
    causeEn: 'The operation stopped before completing. Review the technical detail below.',
    causeAr: 'العملية وقفت قبل ما تكمل. راجع تفاصيل الخطأ تحت والخطوات المقترحة.',
    stepsEn: [
      'Click Retry to run the step again.',
      'Verify your API keys and active models inside Providers.',
      'Simplify the prompt if the request was very long.',
    ],
    stepsAr: [
      'اضغط Retry عشان تعيد المحاولة.',
      'تأكد من صلاحية مفاتيح الـ API والموديل في صفحة Providers.',
      'جرّب تختصر الطلب لو كان طويل جداً.',
    ],
    actionKind: 'retry',
  };
}
