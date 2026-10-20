import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.preprocessing import LabelEncoder
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score
from tensorflow import keras  # type: ignore[reportMissingModuleSource]
layers = keras.layers
import asyncio
from database import get_connection

# Global metrics storage
model_metrics = {}

# Global instances
ann_model = None
rf_model = None
label_encoder = LabelEncoder()
is_trained = False

# Generate synthetic training data
def generate_training_data():
    np.random.seed(42)
    X = []
    y = []

    # Low congestion samples
    for _ in range(200):
        latency = np.random.uniform(10, 400)
        download = np.random.uniform(3, 100)
        upload = np.random.uniform(1, 50)
        X.append([latency, download, upload])
        y.append("Low")

    # Moderate congestion samples
    for _ in range(200):
        latency = np.random.uniform(400, 800)
        download = np.random.uniform(1, 3)
        upload = np.random.uniform(0.5, 1)
        X.append([latency, download, upload])
        y.append("Moderate")

    # High congestion samples
    for _ in range(200):
        latency = np.random.uniform(800, 3000)
        download = np.random.uniform(0, 1)
        upload = np.random.uniform(0, 0.5)
        X.append([latency, download, upload])
        y.append("High")

    return np.array(X), np.array(y)

# Build ANN model
def build_ann(input_dim, num_classes):
    model = keras.Sequential([
        layers.Input(shape=(input_dim,)),
        layers.Dense(64, activation='relu'),
        layers.Dropout(0.2),
        layers.Dense(32, activation='relu'),
        layers.Dropout(0.2),
        layers.Dense(num_classes, activation='softmax')
    ])
    model.compile(
        optimizer='adam',
        loss='sparse_categorical_crossentropy',
        metrics=['accuracy']
    )
    return model

# Train both ANN and Random Forest
async def train_model():
    global ann_model, rf_model, label_encoder, is_trained

    print("Generating training data...")
    X, y = generate_training_data()

    # Try to enrich with real DB data
    try:
        conn = await get_connection()
        rows = await conn.fetch('''
            SELECT latency, download_speed, upload_speed, congestion_level
            FROM network_sessions
            WHERE congestion_level IS NOT NULL
        ''')
        await conn.close()

        if len(rows) > 10:
            for row in rows:
                X = np.vstack([X,
                    [row['latency'], row['download_speed'], row['upload_speed']]])
                y = np.append(y, row['congestion_level'])
            print(f"Enriched with {len(rows)} real readings!")
    except Exception as e:
        print(f"Using synthetic data only: {e}")

    # Encode labels
    y_encoded = label_encoder.fit_transform(y)
    num_classes = len(label_encoder.classes_)

    # Split data
    X_train, X_test, y_train, y_test = train_test_split(
        X, y_encoded, test_size=0.2, random_state=42
    )

    # Train ANN
    print("Training ANN model...")
    ann_model = build_ann(input_dim=X.shape[1], num_classes=num_classes)
    ann_model.fit(
        X_train, y_train,
        epochs=50,
        batch_size=32,
        validation_split=0.1,
        verbose=0
    )

    from sklearn.metrics import classification_report, confusion_matrix

    # Evaluate ANN
    ann_loss, ann_accuracy = ann_model.evaluate(X_test, y_test, verbose=0)
    ann_preds = np.argmax(ann_model.predict(X_test, verbose=0), axis=1)
    ann_report = classification_report(
        y_test, ann_preds,
        target_names=label_encoder.classes_,
        output_dict=True
    )
    ann_cm = confusion_matrix(y_test, ann_preds).tolist()

    print(f"\n{'='*50}")
    print(f"ANN Accuracy: {round(ann_accuracy * 100, 2)}%")
    print(f"ANN Classification Report:")
    print(classification_report(y_test, ann_preds, target_names=label_encoder.classes_))
    print(f"ANN Confusion Matrix:")
    print(confusion_matrix(y_test, ann_preds))
    print(f"{'='*50}\n")

    # Train Random Forest (baseline)
    print("Training Random Forest baseline...")
    rf_model = RandomForestClassifier(n_estimators=100, random_state=42)
    rf_model.fit(X_train, y_train)

    # Evaluate Random Forest
    rf_preds = rf_model.predict(X_test)
    rf_accuracy = accuracy_score(y_test, rf_preds)
    rf_report = classification_report(
        y_test, rf_preds,
        target_names=label_encoder.classes_,
        output_dict=True
    )
    rf_cm = confusion_matrix(y_test, rf_preds).tolist()

    print(f"\n{'='*50}")
    print(f"Random Forest Accuracy: {round(rf_accuracy * 100, 2)}%")
    print(f"Random Forest Classification Report:")
    print(classification_report(y_test, rf_preds, target_names=label_encoder.classes_))
    print(f"Random Forest Confusion Matrix:")
    print(confusion_matrix(y_test, rf_preds))
    print(f"{'='*50}\n")

    is_trained = True
    print("Both models trained successfully! ✅")

    # Store metrics globally for API access
    global model_metrics
    model_metrics = {
        "ann": {
            "accuracy": round(ann_accuracy * 100, 2),
            "precision": round(ann_report["weighted avg"]["precision"] * 100, 2),
            "recall": round(ann_report["weighted avg"]["recall"] * 100, 2),
            "f1_score": round(ann_report["weighted avg"]["f1-score"] * 100, 2),
            "confusion_matrix": ann_cm,
            "per_class": {
                k: {
                    "precision": round(v["precision"] * 100, 2),
                    "recall": round(v["recall"] * 100, 2),
                    "f1_score": round(v["f1-score"] * 100, 2),
                }
                for k, v in ann_report.items()
                if k in label_encoder.classes_
            }
        },
        "rf": {
            "accuracy": round(rf_accuracy * 100, 2),
            "precision": round(rf_report["weighted avg"]["precision"] * 100, 2),
            "recall": round(rf_report["weighted avg"]["recall"] * 100, 2),
            "f1_score": round(rf_report["weighted avg"]["f1-score"] * 100, 2),
            "confusion_matrix": rf_cm,
            "per_class": {
                k: {
                    "precision": round(v["precision"] * 100, 2),
                    "recall": round(v["recall"] * 100, 2),
                    "f1_score": round(v["f1-score"] * 100, 2),
                }
                for k, v in rf_report.items()
                if k in label_encoder.classes_
            }
        }
    }

    return model_metrics

# Predict using ANN (primary)
def predict_congestion(latency: float, download_speed: float, upload_speed: float):
    global ann_model, label_encoder, is_trained

    if not is_trained or ann_model is None:
        return "Unknown"

    features = np.array([[latency, download_speed, upload_speed]])
    prediction = ann_model.predict(features, verbose=0)
    predicted_index = np.argmax(prediction)
    return label_encoder.inverse_transform([predicted_index])[0]

# Predict using Random Forest (baseline)
def predict_congestion_rf(latency: float, download_speed: float, upload_speed: float):
    global rf_model, label_encoder, is_trained

    if not is_trained or rf_model is None:
        return "Unknown"

    features = np.array([[latency, download_speed, upload_speed]])
    prediction = rf_model.predict(features)
    return label_encoder.inverse_transform(prediction)[0]
