import numpy as np
import pandas as pd
import datetime

from geopy.distance import distance as geopy_distance
from geopy.distance import lonlat
import math

parks_data = pd.read_json("parks.json")

def get_target_park():
    day_of_year = datetime.datetime.now().timetuple().tm_yday
    park_idx = day_of_year % len(parks_data) - 2
    target_park = parks_data.iloc[park_idx]
    return target_park

def calculate_pseudomercator_angle(centroid1, centroid2):
    x1, y1 = centroid1
    x2, y2 = centroid2
    angle = math.atan2(y2 - y1, x2 - x1) * 180 / np.pi
    angle = (90 - angle + 360) % 360
    return angle

def calculate_mercator_relative_angle(lat1, lon1, lat2, lon2):
    R =  6378137.0
    def y2lat(y):
        return math.degrees(2 * math.atan(math.exp (y / R)) - math.pi / 2.0)
    def lat2y(lat):
        return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * R
    def x2lng(x):
        return math.degrees(x / R)
    def lon2x(lon):
        return math.radians(lon) * R

    x1, y1 = lon2x(lon1), lat2y(lat1)
    x2, y2 = lon2x(lon2), lat2y(lat2)
    angle = math.atan2(y2 - y1, x2 - x1)
    print(angle)
    return (angle * 180 / np.pi + 360) % 360

def calculate_forward_azimuth(lat1, lon1, lat2, lon2):
    # Convert latitude and longitude from degrees to radians
    lat1_rad = math.radians(lat1)
    lon1_rad = math.radians(lon1)
    lat2_rad = math.radians(lat2)
    lon2_rad = math.radians(lon2)
    
    # Calculate differences in longitudes and latitudes
    diff_lon = lon2_rad - lon1_rad
    
    # Calculate forward azimuth
    y = math.sin(diff_lon) * math.cos(lat2_rad)
    x = math.cos(lat1_rad) * math.sin(lat2_rad) - math.sin(lat1_rad) * math.cos(lat2_rad) * math.cos(diff_lon)
    forward_azimuth = math.atan2(y, x)
    
    # Convert azimuth from radians to degrees
    forward_azimuth_degrees = (math.degrees(forward_azimuth) + 360) % 360
    
    return forward_azimuth_degrees

def get_cardinal_heading(angle):
    direct = ""
    if 0 <= angle < 90:
        direct = "↗️" # "NE"
    elif 90 <= angle < 180:
        direct = "↘️" # "SE"
    elif 180 <= angle < 270:
        direct = "↙️" # "SW"
    elif 270 <= angle < 360:
        direct = "↖️" # "NW"
    
    return direct

def get_cardinal_or_ordinal_heading(angle):
    direct = ""
    if (angle <= 22.5) or (angle >= 337.5):
        direct = "⬆️" # "N"
    elif 22.5 < angle <= 67.5:
        direct = "↗️" # "NE"
    elif 67.5 < angle <= 112.5:
        direct = "➡️" # "E"
    elif 112.5 < angle <= 157.5:
        direct = "↘️" # "SE"
    elif 157.5 < angle <= 202.5:
        direct = "⬇️" # "S"
    elif 202.5 < angle <= 247.5:
        direct = "↙️" # "SW"
    elif 247.5 < angle <= 292.5:
        direct = "⬅️" # "W"
    elif 292.5 < angle <= 337.5:
        direct = "↖️" # "NW"

    return direct

def get_geo_distance(centroid1, centroid2):
    dist = geopy_distance(lonlat(*centroid1), lonlat(*centroid2)).miles
    return dist

#####
#####
#####

def get_distance(centroid1, centroid2):
    dist = get_geo_distance(centroid1, centroid2)
    dist_str = str(round(dist, 2)) + ' mi'
    return dist_str

def get_heading(centroid1, centroid2):
    # lonlat format
    # lon1, lat1 = ref_pt
    # lon2, lat2 = target_pt
    angle = calculate_pseudomercator_angle(centroid1, centroid2)
    direct = get_cardinal_or_ordinal_heading(angle)
    return direct
