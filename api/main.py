import os
from flask import Flask, request, send_from_directory
from park_utils import parks_data, get_target_park, get_distance, get_heading
from flask_cors import CORS

BUILD_DIR = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "naturle", "build")
)

app = Flask(__name__, static_folder=BUILD_DIR, static_url_path="")
CORS(app)

@app.route("/dailyproblem", methods=["GET"])
def daily_problem():
    target_park = get_target_park()
    print(target_park.PARKNAME)

    return {
        "svg" : target_park["svg"],
        "options" : list(parks_data["PARKNAME"])
    }

@app.route("/guess", methods=["POST"])
def guess():
    args = request.get_json()
    target_park = get_target_park()
    response = {
        "solution" : "",
        "distance" : 0,
        "direction" : "N"
    }

    guessed_park_name = args.get("guess_name")
    guessed_park_data = parks_data[parks_data["PARKNAME"] == guessed_park_name].iloc[0]
    if args.get("guess_name") == target_park["PARKNAME"]:
        response["solution"] = guessed_park_name
    else:
        response["distance"] = get_distance(guessed_park_data.latlon_centroid, target_park.latlon_centroid)
        response["direction"] = get_heading(guessed_park_data.mercator_centroid, target_park.mercator_centroid)

    return response

@app.route("/")
def index():
    return send_from_directory(BUILD_DIR, "index.html")

@app.route("/<path:path>")
def static_proxy(path):
    file_path = os.path.join(BUILD_DIR, path)
    if os.path.isfile(file_path):
        return send_from_directory(BUILD_DIR, path)
    return send_from_directory(BUILD_DIR, "index.html")

if __name__ == "__main__":
    app.run(debug=True)
