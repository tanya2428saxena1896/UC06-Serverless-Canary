
/* ==========================================
   UC06 SERVERLESS CANARY
   Frontend Configuration
========================================== */

window.APP_CONFIG = {

    // AWS API Gateway stage base URL (without trailing slash or /feedback).
    // Example after deployment: https://<api-id>.execute-api.ap-south-1.amazonaws.com/Prod
    // Production target config (activate only after verifying live AWS deployment):
    //   API_BASE_URL: "<verified-FeedbackApiBaseUrl>",
    //   USE_DEMO_DATA: false,
    //   ENVIRONMENT: "production"

    API_BASE_URL: "",

    // true = Demo Mode (localStorage)
    // false = AWS Backend Mode (requires verified API_BASE_URL)

    USE_DEMO_DATA: true,

    // Application Information

    APP_NAME: "UC06 Serverless Canary",

    APP_VERSION: "1.0.0",

    ENVIRONMENT: "development"

};
